import { createServerFn } from "@tanstack/react-start";
import { env } from "cloudflare:workers";
import { and, count, desc, eq, gte, inArray, max, sql } from "drizzle-orm";

import { createDatabase, schema } from "#/lib/database";
import { requireFacilityAccess } from "#/lib/functions/access";
import { handleErrors } from "#/lib/functions/middleware";
import { HttpError } from "#/lib/http.server";
import { type DeviceStatus, isReporting, loadDeviceStatuses } from "#/lib/monitoring/device-status";
import { type EventBucket, HOUR_MS } from "#/lib/monitoring/event-buckets";
import { assessHealth, type FacilityHealth, isMonitored } from "#/lib/monitoring/health";
import { REPEATED_TYPES } from "#/lib/monitoring/incidents";
import { loadMonitoringStatus } from "#/lib/monitoring/monitoring-status.server";

// ─── Types ─────────────────────────────────────────────────────────────────

export type AnalyticsTimeRange = "24h" | "7d" | "30d";

export interface RecentAlert {
  id: string;
  severity: string;
  message: string;
  deviceName: string | null;
  createdAt: string;
}

interface SensorMetric {
  deviceId: string;
  value: number;
  unit: string;
  batteryPct: number | null;
  timestamp: string;
}

export interface DeviceInfo {
  id: string;
  name: string;
  type: string;
  status: DeviceStatus;
  zoneName: string | null;
}

export interface FacilityAnalytics extends FacilityHealth {
  facilityId: string;
  facilityName: string;
  range: AnalyticsTimeRange;

  zoneCount: number;
  totalDevices: number;
  /** Cameras and sensors, which are the devices that can report. */
  monitoredDevices: number;
  onlineDevices: number;
  devicesByType: { type: string; count: number }[];

  eventCounts: { severity: string; count: number }[];
  eventBuckets: EventBucket[];
  totalEventsInRange: number;
  anomalyCount: number;

  sensorMetrics: SensorMetric[];

  recordingCount: number;
  totalRecordingDurationSec: number;

  /** The newest events of any severity. */
  recentAlerts: RecentAlert[];
  /** The newest warnings and critical events in the range. */
  priorityAlerts: RecentAlert[];
  devices: DeviceInfo[];
}

// ─── Helpers ────────────────────────────────────────────────────────────────

const ALERT_LIMIT = 20;

const RANGE_MS: Record<AnalyticsTimeRange, number> = {
  "24h": 24 * HOUR_MS,
  "7d": 7 * 24 * HOUR_MS,
  "30d": 30 * 24 * HOUR_MS,
};

// ─── Server function ──────────────────────────────────────────────────────

export const getFacilityAnalytics = createServerFn({ method: "GET" })
  .middleware([handleErrors])
  .validator((data: { facilityId: string; range?: AnalyticsTimeRange }) => {
    if (!data.facilityId) throw new Error("Facility ID is required");
    return { facilityId: data.facilityId, range: data.range ?? "24h" };
  })
  .handler(async ({ data }) => {
    const db = createDatabase(env.DATABASE);
    await requireFacilityAccess(data.facilityId);
    const { facilityId, range } = data;
    const since = new Date(Date.now() - RANGE_MS[range]);

    // ── 1. Facility metadata ────────────────────────────────────────────
    const [facility] = await db
      .select({ name: schema.facility.name })
      .from(schema.facility)
      .where(eq(schema.facility.id, facilityId))
      .limit(1);

    if (!facility) {
      throw new HttpError(404, "Facility not found.");
    }

    // ── 2. Zones ────────────────────────────────────────────────────────
    const zones = await db
      .select({ id: schema.facilityZone.id, name: schema.facilityZone.name })
      .from(schema.facilityZone)
      .where(eq(schema.facilityZone.facilityId, facilityId));

    const zoneMap = new Map(zones.map((z) => [z.id, z.name]));

    // ── 3. Devices ──────────────────────────────────────────────────────
    const [deviceRows, monitoring] = await Promise.all([
      db.select().from(schema.facilityDevice).where(eq(schema.facilityDevice.facilityId, facilityId)),
      loadMonitoringStatus(facilityId),
    ]);

    const statuses = await loadDeviceStatuses(db, facilityId, deviceRows, monitoring);
    const devices: DeviceInfo[] = deviceRows.map((d) => ({
      id: d.id,
      name: d.name,
      type: d.type,
      status: statuses.get(d.id) ?? "unknown",
      zoneName: d.zoneId ? (zoneMap.get(d.zoneId) ?? null) : null,
    }));

    const deviceNameMap = new Map(deviceRows.map((d) => [d.id, d.name]));

    const monitored = devices.filter((d) => isMonitored(d.type));
    const typeCounts = new Map<string, number>();
    for (const { type } of devices) typeCounts.set(type, (typeCounts.get(type) ?? 0) + 1);

    // ── 4. Events in time range ─────────────────────────────────────────
    const event = schema.facilityEvent;
    const eventsInRange = and(eq(event.facilityId, facilityId), gte(event.createdAt, since));
    const alertColumns = {
      id: event.id,
      severity: event.severity,
      message: event.message,
      deviceId: event.deviceId,
      createdAt: event.createdAt,
    };
    const hour = sql<number>`cast(${event.createdAt} / ${sql.raw(String(HOUR_MS))} as integer)`;
    const [eventGroups, recentEventRows, priorityEventRows] = await Promise.all([
      db
        .select({ hour, type: event.type, severity: event.severity, count: count() })
        .from(event)
        .where(eventsInRange)
        .groupBy(hour, event.type, event.severity),
      db
        .select(alertColumns)
        .from(event)
        .where(eq(event.facilityId, facilityId))
        .orderBy(desc(event.createdAt))
        .limit(ALERT_LIMIT),
      // A repeating cause shows once, as its newest event, so it cannot push other alerts off the list. SQLite takes
      // the other columns of a `max()` query from the row that holds the maximum.
      db
        .select({ ...alertColumns, latest: max(event.createdAt) })
        .from(event)
        .where(and(eventsInRange, inArray(event.severity, ["error", "warn"])))
        .groupBy(
          sql`case when ${inArray(event.type, [...REPEATED_TYPES])} then ${event.deviceId} || ${event.type} else ${event.id} end`,
        )
        .orderBy(desc(max(event.createdAt)))
        .limit(ALERT_LIMIT),
    ]);

    const eventSeverityCounts = new Map<string, number>();
    let anomalyCount = 0;
    const buckets = new Map<number, EventBucket>();
    for (const group of eventGroups) {
      eventSeverityCounts.set(group.severity, (eventSeverityCounts.get(group.severity) ?? 0) + group.count);
      if (group.type === "cctv:detection:alert") anomalyCount += group.count;
      const bucket = buckets.get(group.hour) ?? { time: group.hour * HOUR_MS, info: 0, warn: 0, error: 0 };
      bucket[group.severity === "error" || group.severity === "warn" ? group.severity : "info"] += group.count;
      buckets.set(group.hour, bucket);
    }
    const eventBuckets = [...buckets.values()].sort((a, b) => a.time - b.time);
    const totalEventsInRange = eventGroups.reduce((total, group) => total + group.count, 0);

    const toAlert = ({
      id,
      severity,
      message,
      deviceId,
      createdAt,
    }: (typeof recentEventRows)[number]): RecentAlert => ({
      id,
      severity,
      message,
      deviceName: deviceNameMap.get(deviceId ?? "") ?? null,
      createdAt: createdAt.toISOString(),
    });

    // ── 5. Sensor readings ──────────────────────────────────────────────
    // SQLite takes the other columns of a `max()` query from the row that holds the maximum.
    const reading = schema.sensorReading;
    const latestReadings = await db
      .select({
        deviceId: reading.deviceId,
        value: reading.value,
        unit: reading.unit,
        batteryPct: reading.batteryPct,
        timestamp: reading.timestamp,
        latest: max(reading.timestamp),
      })
      .from(reading)
      .where(eq(reading.facilityId, facilityId))
      .groupBy(reading.deviceId);

    // ── 6. Video segments in range ────────────────────────────────────
    const segment = schema.videoSegment;
    const [recordings] = await db
      .select({ count: count(), durationSec: sql<number>`coalesce(sum(${segment.durationSec}), 0)` })
      .from(segment)
      .where(and(eq(segment.facilityId, facilityId), gte(segment.createdAt, since)));

    // ── 7. Health ──────────────────────────────────────────────────────
    const { healthScore, overallStatus } = assessHealth(
      devices.map((device) => device.status),
      eventSeverityCounts.get("error") ?? 0,
      monitoring,
    );

    // ── 8. Return ───────────────────────────────────────────────────────
    return {
      facilityId,
      facilityName: facility.name,
      range,
      overallStatus,
      healthScore,
      zoneCount: zones.length,
      totalDevices: devices.length,
      monitoredDevices: monitored.length,
      onlineDevices: devices.filter((d) => isReporting(d.status)).length,
      devicesByType: [...typeCounts].map(([type, count]) => ({ type, count })),
      eventCounts: [...eventSeverityCounts].map(([severity, count]) => ({ severity, count })),
      eventBuckets,
      totalEventsInRange,
      anomalyCount,
      sensorMetrics: latestReadings.map(({ batteryPct, deviceId, timestamp, unit, value }) => ({
        deviceId,
        value,
        unit,
        batteryPct,
        timestamp: timestamp.toISOString(),
      })),
      recordingCount: recordings?.count ?? 0,
      totalRecordingDurationSec: recordings?.durationSec ?? 0,
      recentAlerts: recentEventRows.map(toAlert),
      priorityAlerts: priorityEventRows.map(toAlert),
      devices,
    } satisfies FacilityAnalytics;
  });
