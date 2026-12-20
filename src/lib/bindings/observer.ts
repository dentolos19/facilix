import { DurableObject } from "cloudflare:workers";

import { createDatabase } from "#/lib/database";
import { createLogger } from "#/lib/logs";
import {
  announceStart,
  initialMonitorState,
  loadMonitorConfig,
  type MonitorContext,
  type MonitorState,
  nextAlarmAt,
  retryDelayMs,
  runMonitorTick,
} from "#/lib/monitoring/monitor";
import type { FacilityEvent, MonitoringStatus, ObserverSocketMessage } from "#/lib/monitoring/types";
import { recordEvent } from "#/lib/monitoring/utils";

const log = createLogger("observer");

interface Observation {
  id: string;
  deviceId: string;
  type: string;
  data: string;
  createdAt: string;
}

function toEvent(row: {
  id: string;
  device_id: string;
  type: string;
  data: string;
  created_at: string;
}): FacilityEvent {
  return {
    id: row.id,
    deviceId: row.device_id,
    type: row.type,
    data: row.data,
    createdAt: row.created_at,
  };
}

/**
 * Observer — A Durable Object for coordinating real-time event observation
 * across the Facilix platform.
 *
 * One instance per facility, keyed by facility ID.
 * Supports both RPC calls (from server functions) and WebSocket connections
 * (from browser clients).
 *
 * RPC (from server functions):
 *   const stub = env.OBSERVER.getByName(facilityId);
 *   await stub.recordEvent("device-abc", "monitoring:started", "{}");
 *   const events = stub.queryEvents("device-abc");
 *
 * WebSocket (from the browser):
 *   const ws = new WebSocket(`${location.origin}/api/facility/${id}/observer/ws`);
 *
 * Monitoring: `startMonitoring` stores a schedule and sets the alarm, which
 * polls sensors, posts heartbeats and records CCTV segments (see
 * `#/lib/monitoring/monitor`). The same alarm purges events older than 24 h.
 */

const MONITOR_KEY = "monitor";
const MONITOR_NEXT_KEY = "monitorNextAt";
const CLEANUP_KEY = "cleanupAt";
const RETENTION_MS = 86_400_000;
const CLEANUP_INTERVAL_MS = 3_600_000;
const FIRST_CLEANUP_DELAY_MS = 60_000;

export class Observer extends DurableObject<Env> {
  private cleanupScheduled = false;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);

    // blockConcurrencyWhile ensures the table exists before any request is
    // delivered — use it for one-time setup only, never for per-request work.
    ctx.blockConcurrencyWhile(async () => {
      ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS observations (
          id          TEXT PRIMARY KEY,
          device_id   TEXT NOT NULL,
          type        TEXT NOT NULL,
          data        TEXT NOT NULL DEFAULT '{}',
          created_at  TEXT NOT NULL DEFAULT (datetime('now'))
        )
      `);

      ctx.storage.sql.exec(`
        CREATE INDEX IF NOT EXISTS idx_observations_device_id
        ON observations(device_id)
      `);

      ctx.storage.sql.exec(`
        CREATE INDEX IF NOT EXISTS idx_observations_type
        ON observations(type)
      `);

      ctx.storage.sql.exec(`
        CREATE INDEX IF NOT EXISTS idx_observations_created_at
        ON observations(created_at)
      `);
    });
  }

  // ── WebSocket handler (called via DO stub .fetch()) ────────────────

  async fetch(request: Request): Promise<Response> {
    const upgrade = request.headers.get("Upgrade")?.toLowerCase();
    if (upgrade !== "websocket") {
      return new Response("Observer DO ready", { status: 200 });
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    this.ctx.acceptWebSocket(server);

    // Send an initial snapshot of recent events
    const recent = this.queryEvents(undefined, undefined, 200);
    this.send(server, { type: "snapshot", events: recent });

    const clientCount = this.ctx.getWebSockets().length;
    log.info("WebSocket client connected", { clientCount, eventsInSnapshot: recent.length });

    return new Response(null, {
      status: 101,
      webSocket: client,
    });
  }

  async webSocketMessage(_ws: WebSocket, _message: string | ArrayBuffer): Promise<void> {
    // Clients are read-only — we ignore incoming messages for now.
    // Future: could support subscription filters here.
  }

  async webSocketClose(_ws: WebSocket, _code: number, _reason: string, _wasClean: boolean): Promise<void> {
    // WebSocket cleanup is automatic — no manual bookkeeping needed.
  }

  async webSocketError(_ws: WebSocket, _error: unknown): Promise<void> {
    // Errors are automatically handled — no-op.
  }

  // ── RPC Methods ─────────────────────────────────────────────────────

  /**
   * Record a new event and broadcast it to all connected WebSocket clients.
   * This is the primary method for recording events.
   */
  async recordEvent(deviceId: string, type: string, data: string): Promise<{ success: boolean }> {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    this.ctx.storage.sql.exec(
      `INSERT INTO observations (id, device_id, type, data, created_at)
       VALUES (?, ?, ?, ?, ?)`,
      id,
      deviceId,
      type,
      data,
      now,
    );

    const event: FacilityEvent = { id, deviceId, type, data, createdAt: now };

    // Broadcast to all connected WebSocket clients
    this.broadcast({ type: "event", event });

    await this.ensureCleanup();

    const clientCount = this.ctx.getWebSockets().length;
    log.debug("Event recorded", { id, type, deviceId, clientCount });

    return { success: true };
  }

  /**
   * Record a new observation for a device (legacy API, also broadcasts).
   */
  async recordObservation(id: string, deviceId: string, type: string, data: string): Promise<{ success: boolean }> {
    const now = new Date().toISOString();

    this.ctx.storage.sql.exec(
      `INSERT OR IGNORE INTO observations (id, device_id, type, data, created_at)
       VALUES (?, ?, ?, ?, ?)`,
      id,
      deviceId,
      type,
      data,
      now,
    );

    const event: FacilityEvent = { id, deviceId, type, data, createdAt: now };
    this.broadcast({ type: "event", event });

    await this.ensureCleanup();

    log.debug("Observation recorded", { id, type, deviceId });

    return { success: true };
  }

  /**
   * Query events, optionally filtered by device and/or type
   * within a time window. Results are newest-first.
   */
  queryEvents(deviceId?: string, type?: string, limit: number = 100): FacilityEvent[] {
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (deviceId) {
      conditions.push("device_id = ?");
      params.push(deviceId);
    }

    if (type) {
      conditions.push("type = ?");
      params.push(type);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    const results = this.ctx.storage.sql.exec<{
      id: string;
      device_id: string;
      type: string;
      data: string;
      created_at: string;
    }>(
      `SELECT id, device_id, type, data, created_at
       FROM observations
       ${where}
       ORDER BY created_at DESC
       LIMIT ?`,
      ...params,
      limit,
    );

    return results.toArray().map(toEvent);
  }

  /**
   * Query observations, optionally filtered by device and/or type
   * within a time window. Results are newest-first.
   *
   * @deprecated Use `queryEvents` instead.
   */
  queryObservations(deviceId?: string, type?: string, since?: string, limit: number = 100): Observation[] {
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (deviceId) {
      conditions.push("device_id = ?");
      params.push(deviceId);
    }

    if (type) {
      conditions.push("type = ?");
      params.push(type);
    }

    if (since) {
      conditions.push("created_at >= ?");
      params.push(since);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    const results = this.ctx.storage.sql.exec<{
      id: string;
      device_id: string;
      type: string;
      data: string;
      created_at: string;
    }>(
      `SELECT id, device_id, type, data, created_at
       FROM observations
       ${where}
       ORDER BY created_at DESC
       LIMIT ?`,
      ...params,
      limit,
    );

    return results.toArray().map((row) => ({
      id: row.id,
      deviceId: row.device_id,
      type: row.type,
      data: row.data,
      createdAt: row.created_at,
    }));
  }

  /**
   * Query events for a specific device within a time window, optionally
   * restricted to a set of event types. Results are oldest-first so callers
   * can iterate the segment timeline in playback order.
   */
  queryByDeviceWindow(deviceId: string, fromIso: string, toIso: string, types: string[] = []): FacilityEvent[] {
    const params: unknown[] = [deviceId, fromIso, toIso];
    let typeClause = "";
    if (types.length > 0) {
      typeClause = ` AND type IN (${types.map(() => "?").join(",")})`;
      params.push(...types);
    }

    const results = this.ctx.storage.sql.exec<{
      id: string;
      device_id: string;
      type: string;
      data: string;
      created_at: string;
    }>(
      `SELECT id, device_id, type, data, created_at
       FROM observations
       WHERE device_id = ? AND created_at BETWEEN ? AND ?${typeClause}
       ORDER BY created_at ASC`,
      ...params,
    );

    return results.toArray().map(toEvent);
  }

  /** Return a summary of observation counts grouped by type. */
  getSummary(): Record<string, number> {
    const results = this.ctx.storage.sql.exec<{
      type: string;
      count: number;
    }>("SELECT type, COUNT(*) AS count FROM observations GROUP BY type");

    return Object.fromEntries(results.toArray().map((r) => [r.type, r.count]));
  }

  // ── Internal helpers ───────────────────────────────────────────────

  /** Send a JSON message to a single WebSocket client. */
  private send(ws: WebSocket, msg: ObserverSocketMessage): void {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      // Client disconnected — ignore.
    }
  }

  /** Broadcast a JSON message to every connected WebSocket client. */
  private broadcast(msg: ObserverSocketMessage): void {
    const sockets = this.ctx.getWebSockets();
    const payload = JSON.stringify(msg);
    for (const ws of sockets) {
      try {
        ws.send(payload);
      } catch {
        // Client disconnected — ignore.
      }
    }
  }

  /**
   * Clear ALL events from the Observer DO and broadcast an empty snapshot
   * to every connected WebSocket client so the UI updates immediately.
   */
  async clearEvents(): Promise<{ success: boolean }> {
    const before = this.ctx.storage.sql.exec<{ cnt: number }>("SELECT COUNT(*) AS cnt FROM observations");
    const countBefore = before.one().cnt;

    this.ctx.storage.sql.exec("DELETE FROM observations");
    await this.ctx.storage.delete(CLEANUP_KEY);
    this.cleanupScheduled = false;
    await this.reschedule();

    // Broadcast empty snapshot so all connected clients see cleared state
    this.broadcast({ type: "snapshot", events: [] });

    log.info("Events cleared", { deletedCount: countBefore });

    return { success: true };
  }

  /**
   * Delete ALL storage for this Observer instance and broadcast empty state.
   *
   * Unlike clearEvents(), this calls ctx.storage.deleteAll() which removes
   * all DO SQLite storage including any internal metadata and alarms.
   * After this call the DO will fully cease to exist on its next shutdown.
   */
  async deleteAllStorage(): Promise<{ success: boolean }> {
    const before = this.ctx.storage.sql.exec<{ cnt: number }>("SELECT COUNT(*) AS cnt FROM observations");
    const countBefore = before.one().cnt;

    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    this.cleanupScheduled = false;

    this.broadcast({ type: "snapshot", events: [] });

    log.info("Observer storage deleted", { deletedEvents: countBefore });

    return { success: true };
  }

  // ── Monitoring ───────────────────────────────────────────────────

  private monitorContext(): MonitorContext {
    return { env: this.env, observer: this };
  }

  async getMonitoringStatus(): Promise<MonitoringStatus> {
    const state = await this.ctx.storage.get<MonitorState>(MONITOR_KEY);
    return state ? "running" : "stopped";
  }

  async startMonitoring(facilityId: string): Promise<MonitoringStatus> {
    if (await this.ctx.storage.get<MonitorState>(MONITOR_KEY)) return "running";

    const now = Date.now();
    const config = await loadMonitorConfig(this.env.DATABASE, facilityId);
    const state = initialMonitorState(facilityId, now);
    await this.ctx.storage.put(MONITOR_KEY, state);
    await this.ctx.storage.put(MONITOR_NEXT_KEY, nextAlarmAt(state, config, now));
    await this.reschedule();

    try {
      await announceStart(this.monitorContext(), state, config);
    } catch (error) {
      log.error("Monitoring start events failed", { error: String(error), facilityId });
    }
    log.info("Monitoring started", { facilityId, cctv: config.cctv.length, sensors: config.sensors.length });
    return "running";
  }

  async stopMonitoring(): Promise<MonitoringStatus> {
    const state = await this.ctx.storage.get<MonitorState>(MONITOR_KEY);
    if (!state) return "stopped";

    await this.ctx.storage.delete([MONITOR_KEY, MONITOR_NEXT_KEY]);
    await this.reschedule();

    const db = createDatabase(this.env.DATABASE);
    await recordEvent(db, this, state.facilityId, null, "monitoring:stopped", "info", "Monitoring stopped", {
      source: "monitor",
      uptimeSec: Math.floor((Date.now() - state.startedAt) / 1000),
    });
    log.info("Monitoring stopped", { facilityId: state.facilityId });
    return "stopped";
  }

  // ── Alarms ───────────────────────────────────────────────────────────

  /** Schedules the first event-log cleanup once events exist. */
  private async ensureCleanup(): Promise<void> {
    if (this.cleanupScheduled) return;
    if ((await this.ctx.storage.get<number>(CLEANUP_KEY)) === undefined) {
      await this.ctx.storage.put(CLEANUP_KEY, Date.now() + FIRST_CLEANUP_DELAY_MS);
      await this.reschedule();
    }
    this.cleanupScheduled = true;
  }

  /** Points the single alarm at the earliest pending task, or clears it. */
  private async reschedule(): Promise<void> {
    const times = [
      await this.ctx.storage.get<number>(MONITOR_NEXT_KEY),
      await this.ctx.storage.get<number>(CLEANUP_KEY),
    ].filter((time): time is number => typeof time === "number");

    if (times.length === 0) {
      await this.ctx.storage.deleteAlarm();
      return;
    }
    const next = Math.min(...times);
    if ((await this.ctx.storage.getAlarm()) !== next) await this.ctx.storage.setAlarm(next);
  }

  /**
   * Alarm handler — runs due monitoring tasks, then purges observations older
   * than 24 hours every hour while any remain.
   */
  async alarm(): Promise<void> {
    const now = Date.now();

    const state = await this.ctx.storage.get<MonitorState>(MONITOR_KEY);
    if (state && ((await this.ctx.storage.get<number>(MONITOR_NEXT_KEY)) ?? 0) <= now) {
      let next: MonitorState;
      let nextAt: number;
      try {
        const config = await loadMonitorConfig(this.env.DATABASE, state.facilityId);
        next = await runMonitorTick(this.monitorContext(), state, config, now);
        nextAt = nextAlarmAt(next, config, Date.now());
      } catch (error) {
        const failures = state.failures + 1;
        const retryAt = now + retryDelayMs(failures);
        log.error("Monitoring tick failed", { error: String(error), facilityId: state.facilityId, failures });
        next = { ...state, failures, retryAt };
        nextAt = retryAt;
      }
      // Monitoring may have been stopped while the tick ran.
      if (await this.ctx.storage.get<MonitorState>(MONITOR_KEY)) {
        await this.ctx.storage.put(MONITOR_KEY, next);
        await this.ctx.storage.put(MONITOR_NEXT_KEY, nextAt);
      }
    }

    const cleanupAt = await this.ctx.storage.get<number>(CLEANUP_KEY);
    if (cleanupAt !== undefined && cleanupAt <= now) await this.cleanup(now);

    await this.reschedule();
  }

  private async cleanupSchedule(remaining: number, now: number): Promise<void> {
    if (remaining > 0) {
      await this.ctx.storage.put(CLEANUP_KEY, now + CLEANUP_INTERVAL_MS);
    } else {
      await this.ctx.storage.delete(CLEANUP_KEY);
      this.cleanupScheduled = false;
    }
  }

  private async cleanup(now: number): Promise<void> {
    const cutoff = new Date(now - RETENTION_MS).toISOString();
    const expired = this.ctx.storage.sql.exec<{ cnt: number }>(
      "SELECT COUNT(*) AS cnt FROM observations WHERE created_at < ?",
      cutoff,
    );
    const expiredCount = expired.one().cnt;
    this.ctx.storage.sql.exec("DELETE FROM observations WHERE created_at < ?", cutoff);
    const remainingCount = this.ctx.storage.sql
      .exec<{ cnt: number }>("SELECT COUNT(*) AS cnt FROM observations")
      .one().cnt;
    await this.cleanupSchedule(remainingCount, now);
    log.info("Alarm cleanup completed", { expiredCount, remainingCount });
  }
}
