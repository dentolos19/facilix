import { createServerFn } from "@tanstack/react-start";
import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";

import { createDatabase, schema } from "#/lib/database";
import { requireFacilityAccess } from "#/lib/functions/access";
import { handleErrors } from "#/lib/functions/middleware";
import { loadMonitoringStatus } from "#/lib/monitoring/monitoring-status.server";
import type { MonitoringStatus } from "#/lib/monitoring/types";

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
  .middleware([handleErrors])
  .validator((data: { facilityId: string }) => {
    if (!data.facilityId) throw new Error("facilityId is required");
    return data;
  })
  .handler(async ({ data }) => {
    await requireFacilityAccess(data.facilityId);
    const status = await loadMonitoringStatus(data.facilityId);
    return { facilityId: data.facilityId, status } satisfies MonitoringActionResult;
  });

/**
 * Start a facility's monitoring: the Observer's alarm polls sensors, posts
 * heartbeats and records CCTV segments until it is stopped.
 */
export const startMonitoring = createServerFn({ method: "POST" })
  .middleware([handleErrors])
  .validator((data: { facilityId: string }) => {
    if (!data.facilityId) throw new Error("facilityId is required");
    return data;
  })
  .handler(async ({ data }) => {
    await requireFacilityAccess(data.facilityId);
    const status = await env.OBSERVER.getByName(data.facilityId).startMonitoring(data.facilityId);
    return { facilityId: data.facilityId, status } satisfies MonitoringActionResult;
  });

/**
 * Stop a facility's monitoring and clear its alarm schedule.
 */
export const stopMonitoring = createServerFn({ method: "POST" })
  .middleware([handleErrors])
  .validator((data: { facilityId: string }) => {
    if (!data.facilityId) throw new Error("facilityId is required");
    return data;
  })
  .handler(async ({ data }) => {
    await requireFacilityAccess(data.facilityId);
    const status = await env.OBSERVER.getByName(data.facilityId).stopMonitoring();
    return { facilityId: data.facilityId, status } satisfies MonitoringActionResult;
  });

/**
 * Clear all events for a facility.
 * Clears both D1 facility_events (persistent) and Observer DO (WebSocket broadcast).
 */
export const clearContainerLogs = createServerFn({ method: "POST" })
  .middleware([handleErrors])
  .validator((data: { facilityId: string }) => {
    if (!data.facilityId) throw new Error("facilityId is required");
    return data;
  })
  .handler(async ({ data }) => {
    await requireFacilityAccess(data.facilityId);
    const db = createDatabase(env.DATABASE);
    await db.delete(schema.facilityEvent).where(eq(schema.facilityEvent.facilityId, data.facilityId));
    // Clears the live feed too, and tells connected clients.
    await env.OBSERVER.getByName(data.facilityId).clearEvents();
    return { success: true };
  });
