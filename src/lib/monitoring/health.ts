import type { DeviceStatus } from "./device-status";

export type OverallStatus = "normal" | "attention" | "critical" | "unknown";

const PENALTIES: Record<DeviceStatus, number> = {
  alert: 5,
  degraded: 5,
  error: 20,
  offline: 10,
  online: 0,
  unknown: 0,
};
const CRITICAL_EVENT_PENALTY = 2;
const MAX_EVENT_PENALTY = 20;

export interface FacilityHealth {
  /** From 0 to 100, or empty while no device is reporting, since nothing is known about the facility. */
  healthScore: number | null;
  overallStatus: OverallStatus;
}

/** Whether a device of this type reports anything. Signals are only drawn on the map. */
export function isMonitored(type: string): boolean {
  return type === "CCTV" || type === "Sensor";
}

/** Judges a facility by its devices and its critical events. A failing device is never averaged away. */
export function assessHealth(statuses: DeviceStatus[], criticalEvents: number): FacilityHealth {
  const known = statuses.filter((status) => status !== "unknown");
  if (known.length === 0 && criticalEvents === 0) return { healthScore: null, overallStatus: "unknown" };

  const devicePenalty = known.reduce((total, status) => total + PENALTIES[status], 0);
  const eventPenalty = Math.min(criticalEvents * CRITICAL_EVENT_PENALTY, MAX_EVENT_PENALTY);
  const healthScore = Math.max(0, 100 - devicePenalty - eventPenalty);
  if (healthScore < 50 || known.includes("error")) return { healthScore, overallStatus: "critical" };
  const needsAttention = criticalEvents > 0 || known.some((status) => status !== "online");
  return { healthScore, overallStatus: needsAttention ? "attention" : "normal" };
}
