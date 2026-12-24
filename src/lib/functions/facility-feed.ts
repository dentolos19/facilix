import { createServerFn } from "@tanstack/react-start";
import { env } from "cloudflare:workers";
import { eq, getTableColumns, max, sql } from "drizzle-orm";
import { z } from "zod";

import { createDatabase, schema } from "#/lib/database";
import { requireFacilityAccess } from "#/lib/functions/access";
import { handleErrors } from "#/lib/functions/middleware";
import { HttpError } from "#/lib/http.server";
import { type DeviceStatus, loadDeviceStatuses } from "#/lib/monitoring/device-status";
import { loadMonitoringStatus } from "#/lib/monitoring/monitoring-status.server";
import type { FeedLayouts } from "#/routes/(platform)/facility.$id/-helpers/types";

export type { FeedGridLayoutItem, FeedLayouts } from "#/routes/(platform)/facility.$id/-helpers/types";

// ─── Types ─────────────────────────────────────────────────────────────────

export interface FeedCctvDevice {
  id: string;
  name: string;
  status: DeviceStatus;
  simulationStream: string;
  zoneName: string | null;
}

export interface FeedSensorDevice {
  id: string;
  name: string;
  status: DeviceStatus;
  sensorType: string;
  threshold: number | null;
  unit: string;
  /** The last reading, or nothing when the sensor has never reported. */
  value: number | null;
  secondaryValue: number | null;
  secondaryUnit: string | null;
  batteryPct: number | null;
  signalRssiDbm: number | null;
  timestamp: string | null;
  zoneName: string | null;
}

export interface FacilityFeedData {
  facilityId: string;
  facilityName: string;
  cctvDevices: FeedCctvDevice[];
  sensorDevices: FeedSensorDevice[];
  feedLayout: FeedLayouts;
}

const gridUnit = z.number().int().min(0).max(10_000);
const gridItems = z
  .array(
    z.object({
      h: gridUnit,
      i: z.string().max(100),
      minH: gridUnit.optional(),
      minW: gridUnit.optional(),
      w: gridUnit,
      x: gridUnit,
      y: gridUnit,
    }),
  )
  .max(1000);

/** One arrangement for each screen width of the feed. Anything else a request carries is dropped. */
const feedLayoutsSchema = z.object({ lg: gridItems, md: gridItems, sm: gridItems }).partial();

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

    const [facility, devices, zones, monitoring] = await Promise.all([
      db.select().from(schema.facility).where(eq(schema.facility.id, data.facilityId)).limit(1),
      db.select().from(schema.facilityDevice).where(eq(schema.facilityDevice.facilityId, data.facilityId)),
      db.select().from(schema.facilityZone).where(eq(schema.facilityZone.facilityId, data.facilityId)),
      loadMonitoringStatus(data.facilityId),
    ]);

    const zoneNameMap = new Map(zones.map((z) => [z.id, z.name]));

    const facilityName = facility[0]?.name ?? "Unknown Facility";
    const statuses = await loadDeviceStatuses(db, data.facilityId, devices, monitoring);

    // ── CCTV devices ──────────────────────────────────────────────────────
    const cctvDevices: FeedCctvDevice[] = devices
      .filter((d) => d.type === "CCTV")
      .map((d) => {
        const props = (d.data ?? {}) as Record<string, unknown>;
        return {
          id: d.id,
          name: d.name,
          status: statuses.get(d.id) ?? "unknown",
          simulationStream: String(props.simulationStream ?? ""),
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
        status: statuses.get(d.id) ?? "unknown",
        sensorType: String(props.sensorType ?? "unknown"),
        threshold: Number(props.threshold) > 0 ? Number(props.threshold) : null,
        unit: String(props.unit ?? reading?.unit ?? ""),
        value: reading?.value ?? null,
        secondaryValue: reading?.secondaryValue ?? null,
        secondaryUnit: reading?.secondaryUnit ?? null,
        batteryPct: reading?.batteryPct ?? null,
        signalRssiDbm: reading?.signalRssiDbm ?? null,
        timestamp: reading?.timestamp.toISOString() ?? null,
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
    const layouts = feedLayoutsSchema.safeParse(data.layouts);
    if (!layouts.success) throw new HttpError(400, "The feed layout is not valid.");
    return { facilityId: data.facilityId, layouts: layouts.data };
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
