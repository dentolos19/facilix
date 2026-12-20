import { createServerFn } from "@tanstack/react-start";
import { env } from "cloudflare:workers";
import { and, eq, inArray } from "drizzle-orm";

import { createDatabase, schema } from "#/lib/database";
import { getAccessContext, requireFacilityAccess } from "#/lib/functions/access";
import { createLogger } from "#/lib/logs";
import type { FacilityStatusEntry, MonitoringStatus } from "#/lib/monitoring/types";

const log = createLogger("server-functions");

// ─── Exported types ───────────────────────────────────────────────────────

export interface MonitoringActionResult {
  facilityId: string;
  status: MonitoringStatus;
}

// ─── Server Functions ─────────────────────────────────────────────────────

/**
 * Get the current status of a facility's monitoring, run by its Observer.
 */
export const getMonitoringStatus = createServerFn({ method: "GET" })
  .validator((data: { facilityId: string }) => {
    if (!data.facilityId) throw new Error("facilityId is required");
    return data;
  })
  .handler(async ({ data }) => {
    await requireFacilityAccess(data.facilityId);
    try {
      const status = await env.OBSERVER.getByName(data.facilityId).getMonitoringStatus();
      return { facilityId: data.facilityId, status } satisfies MonitoringActionResult;
    } catch {
      return { facilityId: data.facilityId, status: "error" } satisfies MonitoringActionResult;
    }
  });

/**
 * Start a facility's monitoring: the Observer's alarm polls sensors, posts
 * heartbeats and records CCTV segments until it is stopped.
 */
export const startMonitoring = createServerFn({ method: "POST" })
  .validator((data: { facilityId: string }) => {
    if (!data.facilityId) throw new Error("facilityId is required");
    return data;
  })
  .handler(async ({ data }) => {
    await requireFacilityAccess(data.facilityId);
    try {
      const status = await env.OBSERVER.getByName(data.facilityId).startMonitoring(data.facilityId);
      return { facilityId: data.facilityId, status } satisfies MonitoringActionResult;
    } catch (err) {
      log.error("startMonitoring failed", { error: String(err), facilityId: data.facilityId });
      throw new Error(`Failed to start monitoring for facility ${data.facilityId}`, { cause: err });
    }
  });

/**
 * Stop a facility's monitoring and clear its alarm schedule.
 */
export const stopMonitoring = createServerFn({ method: "POST" })
  .validator((data: { facilityId: string }) => {
    if (!data.facilityId) throw new Error("facilityId is required");
    return data;
  })
  .handler(async ({ data }) => {
    await requireFacilityAccess(data.facilityId);
    try {
      const status = await env.OBSERVER.getByName(data.facilityId).stopMonitoring();
      return { facilityId: data.facilityId, status } satisfies MonitoringActionResult;
    } catch (err) {
      log.error("stopMonitoring failed", { error: String(err), facilityId: data.facilityId });
      throw new Error(`Failed to stop monitoring for facility ${data.facilityId}`, { cause: err });
    }
  });

/**
 * Clear all events for a facility.
 * Clears both D1 facility_events (persistent) and Observer DO (WebSocket broadcast).
 */
export const clearContainerLogs = createServerFn({ method: "POST" })
  .validator((data: { facilityId: string }) => {
    if (!data.facilityId) throw new Error("facilityId is required");
    return data;
  })
  .handler(async ({ data }) => {
    await requireFacilityAccess(data.facilityId);
    try {
      // Clear D1 facility_events
      const db = createDatabase(env.DATABASE);
      await db.delete(schema.facilityEvent).where(eq(schema.facilityEvent.facilityId, data.facilityId));

      // Clear Observer DO and broadcast empty snapshot
      const stub = env.OBSERVER.getByName(data.facilityId);
      await stub.clearEvents();

      return { success: true } as const;
    } catch (err) {
      log.error("clearContainerLogs failed", { error: String(err), facilityId: data.facilityId });
      return { success: false } as const;
    }
  });

/**
 * Batch status check for the dashboard.
 * Returns status for each requested facility ID.
 */
export const getMonitoringStatuses = createServerFn({ method: "POST" })
  .validator((data: { facilityIds: string[] }) => {
    if (!Array.isArray(data.facilityIds)) throw new Error("facilityIds array is required");
    return data;
  })
  .handler(async ({ data }) => {
    const ctx = await getAccessContext();
    if (!ctx || data.facilityIds.length === 0) return [];

    const db = createDatabase(env.DATABASE);
    const allowedFacilityIds = ctx.isAdmin
      ? new Set(data.facilityIds)
      : new Set(
          (
            await db
              .select({ facilityId: schema.facilityMember.facilityId })
              .from(schema.facilityMember)
              .where(
                and(
                  eq(schema.facilityMember.userId, ctx.userId),
                  inArray(schema.facilityMember.facilityId, data.facilityIds),
                ),
              )
          ).map((member) => member.facilityId),
        );
    const results: FacilityStatusEntry[] = [];

    for (const id of data.facilityIds) {
      try {
        if (!allowedFacilityIds.has(id)) continue;
        const status = await env.OBSERVER.getByName(id).getMonitoringStatus();
        results.push({ id, status });
      } catch {
        results.push({ id, status: "error" });
      }
    }

    return results;
  });
