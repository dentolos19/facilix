import { createServerFn } from "@tanstack/react-start";
import { env } from "cloudflare:workers";
import { eq, getTableColumns, max, sql } from "drizzle-orm";

import { createDatabase, schema } from "#/lib/database";
import { requireFacilityAccess } from "#/lib/functions/access";
import { handleErrors } from "#/lib/functions/middleware";
import type { FeedLayouts } from "#/routes/(platform)/facility.$id/-helpers/types";

export type { FeedGridLayoutItem, FeedLayouts } from "#/routes/(platform)/facility.$id/-helpers/types";

// ─── Types ─────────────────────────────────────────────────────────────────

export interface FeedCctvDevice {
  id: string;
  name: string;
  status: string;
  videoSource: string;
  simulationStream: string;
  streamUrl: string;
  streamPath: string;
  deviceId: string;
  zoneName: string | null;
}

export interface FeedSensorDevice {
  id: string;
  name: string;
  status: string;
  sensorType: string;
  unit: string;
  value: number;
  secondaryValue: number | null;
  secondaryUnit: string | null;
  batteryPct: number | null;
  signalRssiDbm: number | null;
  sensorStatus: string;
  timestamp: string;
  zoneName: string | null;
}

export interface FacilityFeedData {
  facilityId: string;
  facilityName: string;
  cctvDevices: FeedCctvDevice[];
  sensorDevices: FeedSensorDevice[];
  feedLayout: FeedLayouts;
}

// ─── Server Functions ──────────────────────────────────────────────────────

/**
 * Fetch all CCTV and Sensor devices with live data for the facility feed tab.
 * Returns a single batched response instead of per-device requests.
 */
export const getFacilityFeed = createServerFn({ method: "GET" })
  .middleware([handleErrors])
  .validator((data: { facilityId: string }) => {
    if (!data.facilityId) throw new Error("Facility ID is required");
    return data;
  })
  .handler(async ({ data }) => {
    const db = createDatabase(env.DATABASE);
    await requireFacilityAccess(data.facilityId);

    const [facility, devices, zones] = await Promise.all([
      db.select().from(schema.facility).where(eq(schema.facility.id, data.facilityId)).limit(1),
      db.select().from(schema.facilityDevice).where(eq(schema.facilityDevice.facilityId, data.facilityId)),
      db.select().from(schema.facilityZone).where(eq(schema.facilityZone.facilityId, data.facilityId)),
    ]);

    const zoneNameMap = new Map(zones.map((z) => [z.id, z.name]));

    const facilityName = facility[0]?.name ?? "Unknown Facility";

    // ── CCTV devices ──────────────────────────────────────────────────────
    const cctvDevices: FeedCctvDevice[] = devices
      .filter((d) => d.type === "CCTV")
      .map((d) => {
        const props = (d.data ?? {}) as Record<string, unknown>;
        return {
          id: d.id,
          name: d.name,
          status: d.status,
          videoSource: String(props.videoSource ?? "simulation"),
          simulationStream: String(props.simulationStream ?? ""),
          streamUrl: String(props.streamUrl ?? ""),
          streamPath: String(props.streamPath ?? ""),
          deviceId: String(props.deviceId ?? ""),
          zoneName: d.zoneId ? (zoneNameMap.get(d.zoneId) ?? null) : null,
        };
      });

    // ── Sensor devices with latest readings ───────────────────────────────
    const sensorDeviceRows = devices.filter((d) => d.type === "Sensor");

    // SQLite takes the other columns of a `max()` query from the row that holds the maximum.
    const latestReadings = await db
      .select({ ...getTableColumns(schema.sensorReading), latest: max(schema.sensorReading.timestamp) })
      .from(schema.sensorReading)
      .where(eq(schema.sensorReading.facilityId, data.facilityId))
      .groupBy(schema.sensorReading.deviceId);
    const latestByDevice = new Map(latestReadings.map((reading) => [reading.deviceId, reading]));

    const sensorDevices: FeedSensorDevice[] = sensorDeviceRows.map((d) => {
      const props = (d.data ?? {}) as Record<string, unknown>;
      const reading = latestByDevice.get(d.id);
      return {
        id: d.id,
        name: d.name,
        status: d.status,
        sensorType: String(props.sensorType ?? "unknown"),
        unit: String(props.unit ?? ""),
        value: reading?.value ?? 0,
        secondaryValue: reading?.secondaryValue ?? null,
        secondaryUnit: reading?.secondaryUnit ?? null,
        batteryPct: reading?.batteryPct ?? null,
        signalRssiDbm: reading?.signalRssiDbm ?? null,
        sensorStatus: reading?.status ?? "unknown",
        timestamp: reading?.timestamp ? new Date(reading.timestamp).toISOString() : "",
        zoneName: d.zoneId ? (zoneNameMap.get(d.zoneId) ?? null) : null,
      };
    });

    // ── Feed layout (stored in facility.data.analyticsFeedGrid) ────────────
    const feedLayout = facility[0]?.data?.analyticsFeedGrid?.layouts ?? {};

    return {
      facilityId: data.facilityId,
      facilityName,
      cctvDevices,
      sensorDevices,
      feedLayout,
    } satisfies FacilityFeedData;
  });

/**
 * Save only the feed grid layout to facility.data.analyticsFeedGrid.layouts.
 * Does not touch any other fields in facility.data.
 */
export const saveFacilityFeedLayout = createServerFn({ method: "POST" })
  .middleware([handleErrors])
  .validator((data: { facilityId: string; layouts: FeedLayouts }) => {
    if (!data.facilityId) throw new Error("Facility ID is required");
    return data;
  })
  .handler(async ({ data }) => {
    const db = createDatabase(env.DATABASE);
    await requireFacilityAccess(data.facilityId);

    // Sets the one key in place, so a layout saved at the same time is never overwritten with an older copy.
    const grid = JSON.stringify({ version: 1, layouts: data.layouts });
    await db
      .update(schema.facility)
      .set({ data: sql`json_set(${schema.facility.data}, '$.analyticsFeedGrid', json(${grid}))` })
      .where(eq(schema.facility.id, data.facilityId));

    return { success: true };
  });
