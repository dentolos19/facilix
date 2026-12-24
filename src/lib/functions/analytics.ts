import { createServerFn } from "@tanstack/react-start";
import { env } from "cloudflare:workers";
import { and, count, desc, eq, getTableColumns, gte, inArray, max, sql } from "drizzle-orm";

import { createDatabase, schema } from "#/lib/database";
import { formatCount, formatMeasurement } from "#/lib/format";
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
export type InsightSeverity = "positive" | "info" | "warn" | "critical";

export interface Insight {
  id: string;
  severity: InsightSeverity;
  title: string;
  description: string;
  evidence: string[];
  recommendedAction?: string;
}

export interface DeviceTypeCount {
  type: string;
  count: number;
}

export interface DeviceStatusCount {
  status: string;
  count: number;
}

export interface RecordingByDevice {
  deviceId: string;
  deviceName: string;
  count: number;
  durationSec: number;
}

export interface RecentAlert {
  id: string;
  severity: string;
  type: string;
  message: string;
  deviceId: string | null;
  deviceName: string | null;
  createdAt: string;
}

export interface SensorMetric {
  deviceId: string;
  deviceName: string;
  sensorType: string;
  value: number;
  unit: string;
  status: DeviceStatus;
  batteryPct: number | null;
  signalRssiDbm: number | null;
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
  generatedAt: string;
  range: AnalyticsTimeRange;

  zoneCount: number;
  totalDevices: number;
  /** Cameras and sensors, which are the devices that can report. */
  monitoredDevices: number;
  onlineDevices: number;
  devicesByType: DeviceTypeCount[];
  devicesByStatus: DeviceStatusCount[];

  eventCounts: { severity: string; count: number }[];
  eventTypeCounts: { type: string; count: number }[];
  eventBuckets: EventBucket[];
  totalEventsInRange: number;
  anomalyCount: number;

  sensorMetrics: SensorMetric[];
  totalSensorReadings: number;

  recordingCount: number;
  totalRecordingDurationSec: number;
  recordingsByDevice: RecordingByDevice[];

  /** The newest events of any severity. */
  recentAlerts: RecentAlert[];
  /** The newest warnings and critical events in the range. */
  priorityAlerts: RecentAlert[];
  devices: DeviceInfo[];

  insights: Insight[];
}

// ─── Helpers ────────────────────────────────────────────────────────────────

const ALERT_LIMIT = 20;

function getSinceDate(range: AnalyticsTimeRange): Date {
  const now = new Date();
  const ms = range === "24h" ? 86_400_000 : range === "7d" ? 604_800_000 : 2_592_000_000;
  return new Date(now.getTime() - ms);
}

function countBy(items: string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const item of items) {
    counts[item] = (counts[item] ?? 0) + 1;
  }
  return counts;
}

function generateInsights(
  devices: DeviceInfo[],
  criticalMessages: string[],
  criticalCount: number,
  sensorMetrics: SensorMetric[],
  anomalyCount: number,
  range: AnalyticsTimeRange,
): Insight[] {
  const insights: Insight[] = [];
  const rangeLabel = range === "24h" ? "last 24 hours" : range === "7d" ? "last 7 days" : "last 30 days";
  const namesOf = (status: DeviceStatus) => devices.filter((d) => d.status === status).map((d) => d.name);
  const measured = (metric: SensorMetric) => `${metric.deviceName}: ${formatMeasurement(metric.value, metric.unit)}`;

  const failing = namesOf("error");
  if (failing.length > 0) {
    insights.push({
      id: "error-devices",
      severity: "critical",
      title: "Devices Not Working",
      description: `${formatCount(failing.length, "device")} reported a fault.`,
      evidence: failing,
      recommendedAction: "Check the power, the connection, and the data source.",
    });
  }

  if (criticalCount > 0) {
    insights.push({
      id: "critical-events",
      severity: "critical",
      title: "Critical Events",
      description: `${formatCount(criticalCount, "critical event")} in the ${rangeLabel}.`,
      evidence: criticalMessages.slice(0, 5),
      recommendedAction: "Review the evidence on the facility map.",
    });
  }

  const offline = namesOf("offline");
  if (offline.length > 0) {
    insights.push({
      id: "offline-devices",
      severity: "warn",
      title: "Offline Devices",
      description: `No video or data from ${formatCount(offline.length, "device")}.`,
      evidence: offline,
      recommendedAction: "Check the power, the connection, and the video or data source.",
    });
  }

  const above = sensorMetrics.filter((metric) => metric.status === "alert");
  if (above.length > 0) {
    insights.push({
      id: "sensor-alerts",
      severity: "warn",
      title: "Readings Above Threshold",
      description: `${formatCount(above.length, "sensor")} above the set threshold.`,
      evidence: above.map(measured),
      recommendedAction: "Inspect the area, or adjust the threshold if the reading is expected.",
    });
  }

  const degraded = namesOf("degraded");
  if (degraded.length > 0) {
    insights.push({
      id: "degraded-devices",
      severity: "warn",
      title: "Degraded Devices",
      description: `${formatCount(degraded.length, "device")} reporting with problems.`,
      evidence: degraded,
      recommendedAction: "Check the battery and the signal.",
    });
  }

  const lowBattery = sensorMetrics.filter((metric) => metric.batteryPct !== null && metric.batteryPct < 20);
  if (lowBattery.length > 0) {
    insights.push({
      id: "low-battery",
      severity: "warn",
      title: "Low Battery",
      description: `${formatCount(lowBattery.length, "sensor")} below 20% battery.`,
      evidence: lowBattery.map((metric) => `${metric.deviceName}: ${metric.batteryPct}%`),
      recommendedAction: "Replace the battery before readings stop.",
    });
  }

  if (anomalyCount > 0) {
    insights.push({
      id: "cctv-anomalies",
      severity: anomalyCount > 10 ? "warn" : "info",
      title: "CCTV Anomalies",
      description: `${formatCount(anomalyCount, "anomaly", "anomalies")} seen on camera in the ${rangeLabel}.`,
      evidence: [],
      recommendedAction: "Review the recordings of the affected cameras.",
    });
  }

  const silent = namesOf("unknown");
  if (silent.length > 0) {
    insights.push({
      id: "silent-devices",
      severity: "info",
      title: "No Recent Data",
      description: `No recent report from ${formatCount(silent.length, "device")}, so the status is unknown.`,
      evidence: silent,
      recommendedAction: "Start monitoring to collect readings.",
    });
  }

  const unmonitored = namesOf("unmonitored");
  if (unmonitored.length > 0) {
    insights.push({
      id: "unmonitored-devices",
      severity: "info",
      title: "Not Monitored",
      description: `Monitoring is off, so nothing checks ${formatCount(unmonitored.length, "device")}.`,
      evidence: unmonitored,
      recommendedAction: "Start monitoring to record readings, video, and alerts.",
    });
  }

  if (insights.length === 0 && devices.length > 0) {
    insights.push({
      id: "all-good",
      severity: "positive",
      title: "No Issues Found",
      description: `Every device is reporting, with no critical events in the ${rangeLabel}.`,
      evidence: [],
    });
  }

  return insights;
}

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
    const since = getSinceDate(range);

    // ── 1. Facility metadata ────────────────────────────────────────────
    const [facility] = await db.select().from(schema.facility).where(eq(schema.facility.id, facilityId)).limit(1);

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

    const totalDevices = devices.length;
    const monitored = devices.filter((d) => isMonitored(d.type));
    const onlineDevices = devices.filter((d) => isReporting(d.status)).length;

    const deviceTypeCounts = countBy(devices.map((d) => d.type));
    const deviceStatusCounts = countBy(devices.map((d) => d.status));

    // ── 4. Events in time range ─────────────────────────────────────────
    const event = schema.facilityEvent;
    const eventsInRange = and(eq(event.facilityId, facilityId), gte(event.createdAt, since));
    const alertColumns = {
      id: event.id,
      severity: event.severity,
      type: event.type,
      message: event.message,
      deviceId: event.deviceId,
      createdAt: event.createdAt,
    };
    const hour = sql<number>`cast(${event.createdAt} / ${sql.raw(String(HOUR_MS))} as integer)`;
    const [eventGroups, recentEventRows, priorityEventRows, criticalEventRows] = await Promise.all([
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
      db
        .select({ message: event.message })
        .from(event)
        .where(and(eventsInRange, eq(event.severity, "error")))
        .orderBy(desc(event.createdAt))
        .limit(5),
    ]);

    const eventSeverityCounts = new Map<string, number>();
    const eventTypeCounts = new Map<string, number>();
    const buckets = new Map<number, EventBucket>();
    for (const group of eventGroups) {
      eventSeverityCounts.set(group.severity, (eventSeverityCounts.get(group.severity) ?? 0) + group.count);
      eventTypeCounts.set(group.type, (eventTypeCounts.get(group.type) ?? 0) + group.count);
      const bucket = buckets.get(group.hour) ?? { time: group.hour * HOUR_MS, info: 0, warn: 0, error: 0 };
      bucket[group.severity === "error" || group.severity === "warn" ? group.severity : "info"] += group.count;
      buckets.set(group.hour, bucket);
    }
    const eventBuckets = [...buckets.values()].sort((a, b) => a.time - b.time);
    const totalEventsInRange = eventGroups.reduce((total, group) => total + group.count, 0);
    const anomalyCount = eventTypeCounts.get("cctv:anomaly") ?? 0;
    const criticalCount = eventSeverityCounts.get("error") ?? 0;

    const toAlert = ({ id, severity, type, message, deviceId, createdAt }: (typeof recentEventRows)[number]) => ({
      id,
      severity,
      type,
      message,
      deviceId,
      deviceName: deviceId ? (deviceNameMap.get(deviceId) ?? null) : null,
      createdAt: createdAt.toISOString(),
    });

    // ── 5. Sensor readings ──────────────────────────────────────────────
    // SQLite takes the other columns of a `max()` query from the row that holds the maximum.
    const reading = schema.sensorReading;
    const [latestReadings, [readingsInRange]] = await Promise.all([
      db
        .select({ ...getTableColumns(reading), latest: max(reading.timestamp) })
        .from(reading)
        .where(eq(reading.facilityId, facilityId))
        .groupBy(reading.deviceId),
      db
        .select({ count: count() })
        .from(reading)
        .where(and(eq(reading.facilityId, facilityId), gte(reading.timestamp, since))),
    ]);

    const sensorMetrics: SensorMetric[] = latestReadings.map((r) => ({
      deviceId: r.deviceId,
      deviceName: deviceNameMap.get(r.deviceId) ?? "Unknown",
      sensorType: r.sensorType,
      value: r.value,
      unit: r.unit,
      status: statuses.get(r.deviceId) ?? "unknown",
      batteryPct: r.batteryPct,
      signalRssiDbm: r.signalRssiDbm,
      timestamp: r.timestamp.toISOString(),
    }));

    // ── 6. Video segments in range ────────────────────────────────────
    const recordingRows = await db
      .select({
        deviceId: schema.videoSegment.deviceId,
        count: count(),
        durationSec: sql<number>`coalesce(sum(${schema.videoSegment.durationSec}), 0)`,
      })
      .from(schema.videoSegment)
      .where(and(eq(schema.videoSegment.facilityId, facilityId), gte(schema.videoSegment.createdAt, since)))
      .groupBy(schema.videoSegment.deviceId);

    const recordingCount = recordingRows.reduce((total, row) => total + row.count, 0);
    const totalRecordingDurationSec = recordingRows.reduce((total, row) => total + row.durationSec, 0);

    const recordingsByDevice: RecordingByDevice[] = recordingRows.map((row) => ({
      ...row,
      deviceName: deviceNameMap.get(row.deviceId) ?? "Unknown",
    }));

    // ── 7. Insights & health ────────────────────────────────────────────
    const insights = generateInsights(
      monitored,
      criticalEventRows.map((row) => row.message),
      criticalCount,
      sensorMetrics,
      anomalyCount,
      range,
    );
    const { healthScore, overallStatus } = assessHealth(
      devices.map((device) => device.status),
      criticalCount,
      monitoring,
    );

    // ── 8. Return ───────────────────────────────────────────────────────
    return {
      facilityId,
      facilityName: facility.name,
      generatedAt: new Date().toISOString(),
      range,
      overallStatus,
      healthScore,
      zoneCount: zones.length,
      totalDevices,
      monitoredDevices: monitored.length,
      onlineDevices,
      devicesByType: Object.entries(deviceTypeCounts).map(([type, count]) => ({
        type,
        count,
      })),
      devicesByStatus: Object.entries(deviceStatusCounts).map(([status, count]) => ({ status, count })),
      eventCounts: [...eventSeverityCounts].map(([severity, count]) => ({ severity, count })),
      eventTypeCounts: [...eventTypeCounts].map(([type, count]) => ({ type, count })),
      eventBuckets,
      totalEventsInRange,
      anomalyCount,
      sensorMetrics,
      totalSensorReadings: readingsInRange?.count ?? 0,
      recordingCount,
      totalRecordingDurationSec,
      recordingsByDevice,
      recentAlerts: recentEventRows.map(toAlert),
      priorityAlerts: priorityEventRows.map(toAlert),
      devices,
      insights,
    } satisfies FacilityAnalytics;
  });
