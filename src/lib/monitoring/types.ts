/** Current state of a facility's monitoring. Only the browser uses `starting` and `stopping`, while it waits. */
export type MonitoringStatus = "starting" | "running" | "stopping" | "stopped" | "error";

/**
 * A single event that flows through the Observer DO.
 * This mirrors the `observations` table schema.
 */
export interface FacilityEvent {
  id: string;
  deviceId: string;
  type: string; // e.g. "monitoring:started", "monitoring:ready", "device:motion", "device:sensor"
  data: string; // arbitrary JSON payload
  createdAt: string; // ISO-8601
}

/**
 * Messages sent from the Observer DO to all connected WebSocket clients.
 */
export type ObserverSocketMessage =
  { type: "snapshot"; events: FacilityEvent[] } | { type: "event"; event: FacilityEvent };
