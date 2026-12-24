import { createServerFn } from "@tanstack/react-start";
import { env } from "cloudflare:workers";
import { and, desc, eq, gte, max, sql } from "drizzle-orm";

import { createDatabase, schema } from "#/lib/database";
import { requireFacilityAccess } from "#/lib/functions/access";
import { handleErrors } from "#/lib/functions/middleware";
import { HISTORY_MS, HISTORY_STEP_MS, type HistoryPoint } from "#/lib/monitoring/sensor-history";

/**
 * Get the latest sensor reading for a given device.
 * Returns null if no reading exists.
 */
export const getLatestSensorReading = createServerFn({ method: "GET" })
  .middleware([handleErrors])
  .validator((data: { facilityId: string; deviceId: string }) => {
    if (!data.facilityId) throw new Error("Facility ID is required");
    if (!data.deviceId) throw new Error("Device ID is required");
    return data;
  })
  .handler(async ({ data }) => {
    const db = createDatabase(env.DATABASE);
    await requireFacilityAccess(data.facilityId);

    const [reading] = await db
      .select()
      .from(schema.sensorReading)
      .where(
        and(eq(schema.sensorReading.facilityId, data.facilityId), eq(schema.sensorReading.deviceId, data.deviceId)),
      )
      .orderBy(desc(schema.sensorReading.timestamp))
      .limit(1);

    return reading ?? null;
  });

/** The highest reading of each step in the last day, oldest first. Steps without a reading are left out. */
export const getSensorHistory = createServerFn({ method: "GET" })
  .middleware([handleErrors])
  .validator((data: { facilityId: string; deviceId: string }) => {
    if (!data.facilityId) throw new Error("Facility ID is required");
    if (!data.deviceId) throw new Error("Device ID is required");
    return data;
  })
  .handler(async ({ data }): Promise<HistoryPoint[]> => {
    const db = createDatabase(env.DATABASE);
    await requireFacilityAccess(data.facilityId);

    const reading = schema.sensorReading;
    const step = sql<number>`cast(${reading.timestamp} / ${sql.raw(String(HISTORY_STEP_MS))} as integer)`;
    const rows = await db
      .select({ step, value: max(reading.value) })
      .from(reading)
      .where(
        and(
          eq(reading.facilityId, data.facilityId),
          eq(reading.deviceId, data.deviceId),
          gte(reading.timestamp, new Date(Date.now() - HISTORY_MS)),
        ),
      )
      .groupBy(step)
      .orderBy(step);

    return rows.flatMap(({ step, value }) => (value === null ? [] : { time: step * HISTORY_STEP_MS, value }));
  });
