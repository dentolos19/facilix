import type { DetailRow } from "#/components/detail-list";
import { formatDuration, formatExact, formatLabel, formatMeasurement } from "#/lib/format";

const LABELS: Record<string, string> = {
  alertCount: "Alerts",
  alertKind: "Alert Type",
  anomalyCount: "Anomalies",
  assetId: "File ID",
  batteryPct: "Battery",
  content: "File Type",
  detectionCount: "Detections",
  durationSec: "Length",
  facilityId: "Facility ID",
  incidentSummary: "Summary",
  operator: "Comparison",
  pluginId: "Plugin ID",
  pluginName: "Plugin",
  sceneSummary: "Scene",
  secondaryValue: "Second Reading",
  segmentId: "Recording ID",
  sensorType: "Sensor Type",
  signalRssiDbm: "Signal",
  sizeBytes: "Size",
  timestamp: "Measured",
  value: "Reading",
};

/** Shown with the value they belong to. */
const UNIT_KEYS = new Set(["secondaryUnit", "unit"]);

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  const power = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length);
  return `${(bytes / 1024 ** power).toFixed(1)} ${units[power - 1]}`;
}

function labelOf(key: string): string {
  return LABELS[key] ?? formatLabel(key.replace(/([a-z])([A-Z])/g, "$1 $2"));
}

function valueOf(key: string, value: unknown, data: Record<string, unknown>): string {
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number") {
    if (key === "batteryPct") return `${Math.round(value)}%`;
    if (key === "confidence") return `${Math.round(value * 100)}%`;
    if (key === "durationSec") return formatDuration(value);
    if (key === "secondaryValue") return formatMeasurement(value, String(data.secondaryUnit ?? ""));
    if (key === "signalRssiDbm") return `${value} dBm`;
    if (key === "sizeBytes") return formatBytes(value);
    if (key === "threshold" || key === "value") return formatMeasurement(value, String(data.unit ?? ""));
    return value.toLocaleString(undefined, { maximumFractionDigits: 2 });
  }
  if (key === "timestamp" && !Number.isNaN(Date.parse(String(value)))) return formatExact(String(value));
  if (Array.isArray(value) && value.every((item) => typeof item !== "object")) return value.join(", ");
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

/** What was recorded with an event, as labeled rows. */
export function eventDataRows(data: Record<string, unknown>): DetailRow[] {
  return Object.entries(data)
    .filter(
      ([key, value]) =>
        value !== null &&
        value !== undefined &&
        value !== "" &&
        !UNIT_KEYS.has(key) &&
        !(Array.isArray(value) && value.length === 0),
    )
    .map(([key, value]) => ({
      isCode: key.endsWith("Id") || (typeof value === "object" && !Array.isArray(value)),
      label: labelOf(key),
      value: valueOf(key, value, data),
    }));
}
