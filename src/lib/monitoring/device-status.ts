/**
 * What a device is doing now, worked out from its configuration and what it last reported.
 *
 * The `status` column only holds what the editor saved, so nothing may show it for a camera or a sensor.
 */

import { and, eq, gte, max } from "drizzle-orm";

import { type createDatabase, schema } from "#/lib/database";
import { getSimulationStream } from "#/lib/simulation/cctv";

import { MAX_POLL_SEC, pollIntervalMs } from "./monitor";
import { isAboveThreshold } from "./thresholds";
import type { MonitoringStatus } from "./types";

export type DeviceStatus = "online" | "alert" | "degraded" | "offline" | "error" | "unknown" | "unmonitored";

/** A sensor that missed this many polls has stopped reporting. */
const MISSED_POLLS = 3;
const MIN_STALE_MS = 5 * 60_000;
/** The longest any sensor can go between readings and still count as reporting. */
const MAX_STALE_MS = MISSED_POLLS * MAX_POLL_SEC * 1000;

interface StatusDevice {
  id: string;
  type: string;
  status: string;
  data: Record<string, unknown>;
}

export interface LastReport {
  /** When the sensor last failed to answer. */
  errorAt?: Date;
  reading?: { status: string; timestamp: Date; value: number };
}

/** Whether the device is sending data, even if what it sends needs attention. */
export function isReporting(status: DeviceStatus): boolean {
  return status === "online" || status === "alert" || status === "degraded";
}

/** While nothing monitors the facility, only what its setup says is known: a camera without a feed is offline. */
export function deriveDeviceStatus(
  device: StatusDevice,
  report: LastReport | undefined,
  monitoring: MonitoringStatus,
  now: Date,
): DeviceStatus {
  if (device.type !== "CCTV" && device.type !== "Sensor") return "unknown";
  if (device.type === "CCTV" && !getSimulationStream(device.data.simulationStream)) return "offline";
  if (monitoring !== "running") return monitoring === "error" ? "unknown" : "unmonitored";
  if (device.type === "CCTV") return "online";

  const readingAt = report?.reading?.timestamp.getTime() ?? 0;
  const errorAt = report?.errorAt?.getTime() ?? 0;
  const staleAfter = Math.max(MIN_STALE_MS, MISSED_POLLS * pollIntervalMs(device.data.pollInterval));
  if (now.getTime() - Math.max(readingAt, errorAt) > staleAfter) return "unknown";
  if (errorAt > readingAt || !report?.reading) return "error";

  const { status, value } = report.reading;
  if (status === "error" || status === "offline") return status;
  if (isAboveThreshold(value, device.data.threshold)) return "alert";
  return status === "degraded" ? "degraded" : "online";
}

/** Reads what each of a facility's devices is doing now. */
export async function loadDeviceStatuses(
  db: ReturnType<typeof createDatabase>,
  facilityId: string,
  devices: StatusDevice[],
  monitoring: MonitoringStatus,
  now = new Date(),
): Promise<Map<string, DeviceStatus>> {
  const since = new Date(now.getTime() - MAX_STALE_MS);
  // SQLite takes the other columns of a `max()` query from the row that holds the maximum.
  const [readings, errors] = await Promise.all([
    db
      .select({
        deviceId: schema.sensorReading.deviceId,
        status: schema.sensorReading.status,
        timestamp: max(schema.sensorReading.timestamp),
        value: schema.sensorReading.value,
      })
      .from(schema.sensorReading)
      .where(and(eq(schema.sensorReading.facilityId, facilityId), gte(schema.sensorReading.timestamp, since)))
      .groupBy(schema.sensorReading.deviceId),
    db
      .select({ deviceId: schema.facilityEvent.deviceId, createdAt: max(schema.facilityEvent.createdAt) })
      .from(schema.facilityEvent)
      .where(
        and(
          eq(schema.facilityEvent.facilityId, facilityId),
          eq(schema.facilityEvent.type, "sensor:error"),
          gte(schema.facilityEvent.createdAt, since),
        ),
      )
      .groupBy(schema.facilityEvent.deviceId),
  ]);

  const reports = new Map<string, LastReport>();
  for (const { deviceId, status, timestamp, value } of readings) {
    if (timestamp) reports.set(deviceId, { reading: { status, timestamp, value } });
  }
  for (const { deviceId, createdAt } of errors) {
    if (deviceId && createdAt) reports.set(deviceId, { ...reports.get(deviceId), errorAt: createdAt });
  }
  return new Map(
    devices.map((device) => [device.id, deriveDeviceStatus(device, reports.get(device.id), monitoring, now)]),
  );
}
