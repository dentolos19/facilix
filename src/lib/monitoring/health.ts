import type { DeviceStatus } from "./device-status";
import type { MonitoringStatus } from "./types";

export type OverallStatus = "normal" | "attention" | "critical" | "unknown" | "unmonitored";

const PENALTIES: Record<DeviceStatus, number> = {
  alert: 5,
  degraded: 5,
  error: 20,
  offline: 10,
  online: 0,
  unknown: 0,
  unmonitored: 0,
};
const CRITICAL_EVENT_PENALTY = 2;
const MAX_EVENT_PENALTY = 20;

export interface FacilityHealth {
  /** From 0 to 100, or empty while nothing monitors the facility or no device is reporting, since nothing is known about it. */
  healthScore: number | null;
  overallStatus: OverallStatus;
}

/** Whether a device of this type reports anything. Signals are only drawn on the map. */
export function isMonitored(type: string): boolean {
  return type === "CCTV" || type === "Sensor";
}

/**
 * Judges a facility by its devices and its critical events. A failing device is never averaged away, and a facility
 * that nothing monitors is never judged, since its latest events only say how it was.
 */
export function assessHealth(
  statuses: DeviceStatus[],
  criticalEvents: number,
  monitoring: MonitoringStatus,
): FacilityHealth {
  if (monitoring === "error") return { healthScore: null, overallStatus: "unknown" };
  if (monitoring !== "running") return { healthScore: null, overallStatus: "unmonitored" };
  const known = statuses.filter((status) => status !== "unknown");
  if (known.length === 0 && criticalEvents === 0) return { healthScore: null, overallStatus: "unknown" };

  const devicePenalty = known.reduce((total, status) => total + PENALTIES[status], 0);
  const eventPenalty = Math.min(criticalEvents * CRITICAL_EVENT_PENALTY, MAX_EVENT_PENALTY);
  const healthScore = Math.max(0, 100 - devicePenalty - eventPenalty);
  if (healthScore < 50 || known.includes("error")) return { healthScore, overallStatus: "critical" };
  const needsAttention = criticalEvents > 0 || known.some((status) => status !== "online");
  return { healthScore, overallStatus: needsAttention ? "attention" : "normal" };
}
