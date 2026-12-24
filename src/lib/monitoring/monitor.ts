/**
 * Facility monitoring, run by the Observer Durable Object's alarm.
 *
 * While monitoring is on, one alarm polls sensors, posts heartbeats and
 * records a CCTV segment at every 30 s clock boundary. Nothing runs, and
 * nothing is billed, while it is off.
 *
 * The scheduling and sensor logic here is pure so it can be tested without a
 * Workers runtime; the Observer supplies the clock, D1, R2 and Workflow
 * bindings.
 */

import { eq } from "drizzle-orm";

import { createDatabase, schema } from "#/lib/database";
import { formatLabel, formatMeasurement } from "#/lib/format";
import { readBody } from "#/lib/http.server";
import { createLogger, describeError } from "#/lib/logs";
import {
  getSimulationStream,
  sampleChunkIndex,
  sampleChunkKey,
  SEGMENT_SEC,
  segmentWindow,
  type SimulationStream,
} from "#/lib/simulation/cctv";
import { readSimulationSensor } from "#/lib/simulation/sensors";

import { type EventSink, recordEvent, recordSensorReading, type SensorReadingInput } from "./history";
import type { Fetcher } from "./roboflow";
import { isAboveThreshold } from "./thresholds";

const log = createLogger("monitor");

export const HEARTBEAT_SEC = 120;
const DEFAULT_POLL_SEC = 30;
const MIN_POLL_SEC = 5;
export const MAX_POLL_SEC = 3600;
const PULL_TIMEOUT_MS = 10_000;
/** A reading is a small JSON object, so anything larger is not a sensor. */
const MAX_PULL_BYTES = 64 * 1024;
const RETRY_BASE_MS = 2_000;
const RETRY_MAX_MS = 60_000;

// ─── Config ────────────────────────────────────────────────────────────────

interface CctvTarget {
  id: string;
  name: string;
  stream: SimulationStream | undefined;
}

export interface SensorTarget {
  id: string;
  name: string;
  dataSource: string;
  sensorType: string;
  pullUrl: string;
  simulationDeviceId: string;
  pollIntervalMs: number;
  threshold: number;
  unit: string;
}

export interface MonitorConfig {
  cctv: CctvTarget[];
  sensors: SensorTarget[];
}

type DeviceRow = Pick<typeof schema.facilityDevice.$inferSelect, "id" | "name" | "type" | "data">;

export function pollIntervalMs(raw: unknown): number {
  const sec = Number(raw);
  if (!Number.isFinite(sec) || sec <= 0) return DEFAULT_POLL_SEC * 1000;
  return Math.min(MAX_POLL_SEC, Math.max(MIN_POLL_SEC, sec)) * 1000;
}

function finiteOr(raw: unknown, fallback: number): number {
  const value = Number(raw);
  return Number.isFinite(value) ? value : fallback;
}

export function buildMonitorConfig(devices: DeviceRow[]): MonitorConfig {
  return {
    cctv: devices
      .filter((d) => d.type === "CCTV")
      .map((d) => ({ id: d.id, name: d.name, stream: getSimulationStream(d.data.simulationStream) })),
    sensors: devices
      .filter((d) => d.type === "Sensor")
      .map((d) => ({
        id: d.id,
        name: d.name,
        dataSource: String(d.data.sensorDataSource ?? "simulation")
          .trim()
          .toLowerCase(),
        sensorType: String(d.data.sensorType ?? ""),
        pullUrl: String(d.data.pullUrl ?? ""),
        simulationDeviceId: String(d.data.simulationDeviceId ?? ""),
        pollIntervalMs: pollIntervalMs(d.data.pollInterval),
        threshold: finiteOr(d.data.threshold, 0),
        unit: String(d.data.unit ?? ""),
      })),
  };
}

export async function loadMonitorConfig(database: D1Database, facilityId: string): Promise<MonitorConfig> {
  const db = createDatabase(database);
  const devices = await db
    .select({
      id: schema.facilityDevice.id,
      name: schema.facilityDevice.name,
      type: schema.facilityDevice.type,
      data: schema.facilityDevice.data,
    })
    .from(schema.facilityDevice)
    .where(eq(schema.facilityDevice.facilityId, facilityId));
  return buildMonitorConfig(devices);
}

// ─── Schedule ──────────────────────────────────────────────────────────────

export interface MonitorState {
  facilityId: string;
  startedAt: number;
  heartbeatAt: number;
  segmentAt: number;
  sensorAt: Record<string, number>;
  failures: number;
  retryAt?: number;
}

export function initialMonitorState(facilityId: string, now: number): MonitorState {
  return {
    facilityId,
    startedAt: now,
    heartbeatAt: now + HEARTBEAT_SEC * 1000,
    segmentAt: segmentWindow(now).endMs,
    sensorAt: {},
    failures: 0,
  };
}

/** Exponential backoff after `failures` consecutive failed ticks. */
export function retryDelayMs(failures: number): number {
  return Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** Math.max(0, failures - 1));
}

/** Sensors whose poll is due; a sensor never polled is due now. */
export function dueSensors(state: MonitorState, sensors: SensorTarget[], now: number): SensorTarget[] {
  return sensors.filter((sensor) => (state.sensorAt[sensor.id] ?? now) <= now);
}

/** The next time the alarm must fire. */
export function nextAlarmAt(state: MonitorState, config: MonitorConfig, now: number): number {
  if (state.retryAt !== undefined) return Math.max(now + 1, state.retryAt);

  const times = [state.heartbeatAt];
  if (config.cctv.some((camera) => camera.stream)) times.push(state.segmentAt);
  for (const sensor of config.sensors) {
    if (sensor.dataSource === "http-push") continue;
    times.push(state.sensorAt[sensor.id] ?? now);
  }
  return Math.max(now + 1, Math.min(...times));
}

// ─── Sensors ───────────────────────────────────────────────────────────────

interface SensorRead {
  value: number | null;
  status: string;
  /** What some sensors send besides the measurement. */
  extra: Partial<Pick<SensorReadingInput, "batteryPct" | "secondaryUnit" | "secondaryValue" | "signalRssiDbm">>;
}

function isHttpUrl(value: string): boolean {
  return URL.canParse(value) && ["http:", "https:"].includes(new URL(value).protocol);
}

/** Drops a URL's credentials and query, which can hold a key, before it reaches an event or the assistant. */
export function withoutQuery(value: string): string {
  if (!URL.canParse(value)) return value;
  const { origin, pathname } = new URL(value);
  return `${origin}${pathname}`;
}

export async function readSensor(
  sensor: SensorTarget,
  now: number,
  fetcher: Fetcher = (input, init) => fetch(input, init),
): Promise<SensorRead> {
  if (sensor.dataSource === "simulation") {
    if (!sensor.simulationDeviceId) return { value: null, status: "no_source", extra: {} };
    const reading = readSimulationSensor(sensor.simulationDeviceId, new Date(now));
    if (!reading) return { value: null, status: "unknown_simulation_device", extra: {} };
    return {
      value: reading.value,
      status: reading.status,
      extra: {
        batteryPct: reading.batteryPct,
        signalRssiDbm: reading.signalRssiDbm,
        secondaryValue: reading.secondaryValue,
        secondaryUnit: reading.secondaryUnit,
      },
    };
  }

  if (sensor.dataSource === "http-pull") {
    if (!sensor.pullUrl) return { value: null, status: "no_source", extra: {} };
    try {
      if (!isHttpUrl(sensor.pullUrl)) return { value: null, status: "invalid_url", extra: {} };
      const response = await fetcher(sensor.pullUrl, { signal: AbortSignal.timeout(PULL_TIMEOUT_MS) });
      if (!response.ok) return { value: null, status: `http_${response.status}`, extra: {} };
      const body = await readBody(response, MAX_PULL_BYTES);
      const data = (await body.json()) as Record<string, unknown>;
      const raw = data.value;
      if (raw === undefined || raw === null) return { value: null, status: "missing_value", extra: {} };
      const value = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() ? Number(raw) : Number.NaN;
      if (!Number.isFinite(value)) return { value: null, status: "invalid_value", extra: {} };
      const extra: SensorRead["extra"] = {};
      if (typeof data.batteryPct === "number") extra.batteryPct = data.batteryPct;
      if (typeof data.signalRssiDbm === "number") extra.signalRssiDbm = data.signalRssiDbm;
      return { value, status: "ok", extra };
    } catch (error) {
      return { value: null, status: error instanceof Error ? error.message : String(error), extra: {} };
    }
  }

  if (sensor.dataSource === "http-push") return { value: null, status: "push_only", extra: {} };
  return { value: null, status: "no_source", extra: {} };
}

interface MonitorEvent {
  deviceId: string;
  type: string;
  severity: "info" | "warn" | "error";
  message: string;
  data: Record<string, unknown>;
}

/** Turns a sensor read into the event that people see. */
export function sensorEvent(sensor: SensorTarget, read: SensorRead, now: number): MonitorEvent {
  if (read.value === null) {
    return {
      deviceId: sensor.id,
      type: "sensor:error",
      severity: "error",
      message: `${sensor.name} is not answering`,
      data: { pullUrl: withoutQuery(sensor.pullUrl), status: read.status, source: sensor.dataSource },
    };
  }

  const data = {
    value: read.value,
    unit: sensor.unit,
    status: read.status,
    sensorType: sensor.sensorType,
    threshold: sensor.threshold,
    source: sensor.dataSource,
    timestamp: now,
    ...read.extra,
  };
  const reading = `${formatLabel(sensor.sensorType)} is ${formatMeasurement(read.value, sensor.unit)}`;

  if (isAboveThreshold(read.value, sensor.threshold)) {
    return {
      deviceId: sensor.id,
      type: "sensor:alert",
      severity: "warn",
      message: `${reading}, above the limit of ${formatMeasurement(sensor.threshold, sensor.unit)}`,
      data,
    };
  }

  return {
    deviceId: sensor.id,
    type: "sensor:reading",
    severity: "info",
    message: reading,
    data,
  };
}

export function heartbeatEvent(state: MonitorState, now: number): MonitorEvent {
  return {
    deviceId: state.facilityId,
    type: "monitoring:heartbeat",
    severity: "info",
    message: "Monitoring is running",
    data: { uptimeSec: Math.floor((now - state.startedAt) / 1000) },
  };
}

// ─── Tick ──────────────────────────────────────────────────────────────────

export interface MonitorContext {
  env: Pick<Env, "DATABASE" | "BUCKET" | "PROCESSOR">;
  observer: EventSink;
  fetcher?: Fetcher;
}

async function emit(ctx: MonitorContext, facilityId: string, event: MonitorEvent): Promise<void> {
  const db = createDatabase(ctx.env.DATABASE);
  const deviceId = event.deviceId === facilityId ? null : event.deviceId;
  await recordEvent(db, ctx.observer, facilityId, deviceId, event.type, event.severity, event.message, {
    ...event.data,
    source: event.data.source ?? "monitor",
  });
}

/** Posts what is being monitored, and which cameras cannot be. */
export async function announceStart(ctx: MonitorContext, state: MonitorState, config: MonitorConfig) {
  for (const camera of config.cctv) {
    await emit(
      ctx,
      state.facilityId,
      camera.stream
        ? {
            deviceId: camera.id,
            type: "cctv:monitoring:started",
            severity: "info",
            message: `${camera.name} is being monitored`,
            data: { simulationStream: camera.stream.name, segmentDurationSec: SEGMENT_SEC },
          }
        : {
            deviceId: camera.id,
            type: "cctv:error",
            severity: "warn",
            message: `${camera.name} has no video feed and is not monitored`,
            data: {},
          },
    );
  }
  for (const sensor of config.sensors) {
    await emit(ctx, state.facilityId, {
      deviceId: sensor.id,
      type: "sensor:monitoring:started",
      severity: "info",
      message: `${sensor.name} is being monitored`,
      data: {
        sensorType: sensor.sensorType,
        dataSource: sensor.dataSource,
        threshold: sensor.threshold,
        unit: sensor.unit,
      },
    });
  }
  await emit(ctx, state.facilityId, {
    deviceId: state.facilityId,
    type: "monitoring:ready",
    severity: "info",
    message: "Monitoring is ready",
    data: { cctvCount: config.cctv.length, sensorCount: config.sensors.length },
  });
}

/**
 * Runs every task that is due at `now` and returns the next state. Each task
 * fails on its own: a failing sensor or camera posts an error event and the
 * rest still run.
 */
export async function runMonitorTick(
  ctx: MonitorContext,
  state: MonitorState,
  config: MonitorConfig,
  now: number,
): Promise<MonitorState> {
  const next: MonitorState = { ...state, sensorAt: { ...state.sensorAt }, failures: 0, retryAt: undefined };
  const db = createDatabase(ctx.env.DATABASE);

  // At the same time, so a sensor that times out does not hold up the others, the heartbeat, or the recordings.
  const pollSensor = async (sensor: SensorTarget) => {
    next.sensorAt[sensor.id] = now + sensor.pollIntervalMs;
    if (sensor.dataSource === "http-push") return;
    try {
      const read = await readSensor(sensor, now, ctx.fetcher);
      await emit(ctx, state.facilityId, sensorEvent(sensor, read, now));
      if (read.value !== null) {
        await recordSensorReading(db, {
          facilityId: state.facilityId,
          deviceId: sensor.id,
          sensorType: sensor.sensorType,
          value: read.value,
          unit: sensor.unit,
          status: read.status,
          source: sensor.dataSource,
          timestamp: new Date(now),
          ...read.extra,
        });
      }
    } catch (error) {
      await emit(ctx, state.facilityId, {
        deviceId: sensor.id,
        type: "sensor:error",
        severity: "error",
        message: `${sensor.name} could not be checked`,
        data: { error: describeError(error) },
      });
    }
  };
  await Promise.all(dueSensors(state, config.sensors, now).map(pollSensor));

  // Drop schedule entries for removed sensors.
  const sensorIds = new Set(config.sensors.map((sensor) => sensor.id));
  for (const id of Object.keys(next.sensorAt)) {
    if (!sensorIds.has(id)) delete next.sensorAt[id];
  }

  if (state.heartbeatAt <= now) {
    await emit(ctx, state.facilityId, heartbeatEvent(state, now));
    next.heartbeatAt = now + HEARTBEAT_SEC * 1000;
  }

  if (state.segmentAt <= now) {
    // Record the most recent completed window only; a late alarm skips missed ones.
    const window = segmentWindow(segmentWindow(now).startMs - 1);
    for (const camera of config.cctv) {
      if (!camera.stream) continue;
      try {
        await recordSampleSegment(ctx, state.facilityId, camera, camera.stream, window);
      } catch (error) {
        log.error("segment_capture_failed", { error, deviceId: camera.id });
        await emit(ctx, state.facilityId, {
          deviceId: camera.id,
          type: "cctv:segment:error",
          severity: "warn",
          message: `${camera.name} could not be recorded`,
          data: { error: describeError(error) },
        });
      }
    }
    next.segmentAt = segmentWindow(now).endMs;
  }

  return next;
}

// ─── CCTV segments ─────────────────────────────────────────────────────────

/** Workflow instance ids allow letters, digits, `-` and `_`, up to 100 characters. */
export function segmentIds(deviceId: string, windowIndex: number): { segmentId: string; processId: string } {
  const segmentId = `${deviceId}-${windowIndex}`.replace(/[^\w-]/g, "_");
  return { segmentId, processId: `segment-${segmentId}` };
}

/**
 * Records the clock-aligned window as a segment pointing at the pre-cut sample
 * chunk that was live, then dispatches the Processor. Idempotent per window.
 */
async function recordSampleSegment(
  ctx: MonitorContext,
  facilityId: string,
  camera: CctvTarget,
  stream: SimulationStream,
  window: { index: number; startMs: number; endMs: number },
): Promise<void> {
  const db = createDatabase(ctx.env.DATABASE);
  const chunk = sampleChunkIndex(stream, window.startMs);
  const assetId = sampleChunkKey(stream.name, chunk);

  const head = await ctx.env.BUCKET.head(assetId);
  if (!head) throw new Error(`Sample chunk ${assetId} is not uploaded. Run \`just samples\`.`);

  await db
    .insert(schema.asset)
    .values({ id: assetId, name: assetId, type: "video/mp4", size: head.size, hash: "" })
    .onConflictDoNothing();

  const { segmentId, processId } = segmentIds(camera.id, window.index);
  const startedAt = new Date(window.startMs);
  const endedAt = new Date(window.endMs);

  const inserted = await db
    .insert(schema.videoSegment)
    .values({
      id: segmentId,
      assetId,
      facilityId,
      deviceId: camera.id,
      durationSec: SEGMENT_SEC,
      startedAt,
      endedAt,
      data: { sample: { name: stream.name, chunk } },
    })
    .onConflictDoNothing()
    .returning({ id: schema.videoSegment.id });
  if (inserted.length === 0) return;

  await db.insert(schema.facilityProcess).values({
    id: processId,
    facilityId,
    deviceId: camera.id,
    segmentId,
    kind: "segment",
    name: "facilix-processor",
  });

  await emit(ctx, facilityId, {
    deviceId: camera.id,
    type: "cctv:segment:stored",
    severity: "info",
    message: `Recording saved (${(head.size / (1024 * 1024)).toFixed(1)} MB)`,
    data: {
      assetId,
      segmentId,
      durationSec: SEGMENT_SEC,
      contentType: "video/mp4",
      sizeBytes: head.size,
      sample: stream.name,
      chunk,
    },
  });

  try {
    await ctx.env.PROCESSOR.create({
      id: processId,
      params: {
        kind: "segment",
        facilityId,
        deviceId: camera.id,
        segmentId,
        assetId,
        startedAt: startedAt.toISOString(),
        endedAt: endedAt.toISOString(),
        durationSec: SEGMENT_SEC,
        processId,
        sample: { name: stream.name, chunk },
      },
    });
  } catch (error) {
    const message = describeError(error);
    await db
      .update(schema.facilityProcess)
      .set({
        status: "errored",
        error: { name: error instanceof Error ? error.name : "WorkflowCreateError", message },
        completedAt: new Date(),
      })
      .where(eq(schema.facilityProcess.id, processId));
    throw error;
  }
}
