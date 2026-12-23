import { createServerFn } from "@tanstack/react-start";
import { env } from "cloudflare:workers";
import { and, desc, eq, gte, max, sql } from "drizzle-orm";

import { createDatabase, schema } from "#/lib/database";
import { requireFacilityAccess } from "#/lib/functions/access";
import { handleErrors } from "#/lib/functions/middleware";
import { HISTORY_MS, HISTORY_STEP_MS, type HistoryPoint } from "#/lib/monitoring/sensor-history";

// ─── Types ─────────────────────────────────────────────────────────────────

export interface SensorReadingRow {
  id: string;
  facilityId: string;
  deviceId: string;
  sensorType: string;
  value: number;
  unit: string;
  status: string;
  secondaryValue: number | null;
  secondaryUnit: string | null;
  batteryPct: number | null;
  signalRssiDbm: number | null;
  source: string;
  timestamp: Date;
  createdAt: Date;
}

function toRow(r: typeof schema.sensorReading.$inferSelect): SensorReadingRow {
  return {
    id: r.id,
    facilityId: r.facilityId,
    deviceId: r.deviceId,
    sensorType: r.sensorType,
    value: r.value,
    unit: r.unit,
    status: r.status,
    secondaryValue: r.secondaryValue,
    secondaryUnit: r.secondaryUnit,
    batteryPct: r.batteryPct,
    signalRssiDbm: r.signalRssiDbm,
    source: r.source,
    timestamp: r.timestamp,
    createdAt: r.createdAt,
  };
}

// ─── Server functions ──────────────────────────────────────────────────────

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

    return reading ? toRow(reading) : null;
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
