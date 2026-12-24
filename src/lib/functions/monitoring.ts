import { createServerFn } from "@tanstack/react-start";
import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";

import { createDatabase, schema } from "#/lib/database";
import { requireFacilityAccess } from "#/lib/functions/access";
import { handleErrors } from "#/lib/functions/middleware";
import { loadMonitoringStatus } from "#/lib/monitoring/monitoring-status.server";

function requireFacilityId(data: { facilityId: string }) {
  if (!data.facilityId) throw new Error("facilityId is required");
  return data;
}

/** Get whether a facility's Observer is monitoring it. */
export const getMonitoringStatus = createServerFn({ method: "GET" })
  .middleware([handleErrors])
  .validator(requireFacilityId)
  .handler(async ({ data }) => {
    await requireFacilityAccess(data.facilityId);
    return loadMonitoringStatus(data.facilityId);
  });

/** Start monitoring: the Observer's alarm polls sensors, posts heartbeats, and records cameras until it is stopped. */
export const startMonitoring = createServerFn({ method: "POST" })
  .middleware([handleErrors])
  .validator(requireFacilityId)
  .handler(async ({ data }) => {
    await requireFacilityAccess(data.facilityId);
    return env.OBSERVER.getByName(data.facilityId).startMonitoring(data.facilityId);
  });

/** Stop monitoring and clear its alarm. */
export const stopMonitoring = createServerFn({ method: "POST" })
  .middleware([handleErrors])
  .validator(requireFacilityId)
  .handler(async ({ data }) => {
    await requireFacilityAccess(data.facilityId);
    return env.OBSERVER.getByName(data.facilityId).stopMonitoring();
  });

/** Delete every event of a facility, and clear the live feed of everyone who has it open. */
export const clearFacilityEvents = createServerFn({ method: "POST" })
  .middleware([handleErrors])
  .validator(requireFacilityId)
  .handler(async ({ data }) => {
    await requireFacilityAccess(data.facilityId);
    const db = createDatabase(env.DATABASE);
    await db.delete(schema.facilityEvent).where(eq(schema.facilityEvent.facilityId, data.facilityId));
    await env.OBSERVER.getByName(data.facilityId).clearEvents();
  });
