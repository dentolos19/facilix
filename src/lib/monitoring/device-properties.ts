import type { DetailRow } from "#/components/detail-list";
import { formatDuration, formatLabel, formatMeasurement } from "#/lib/format";
import { getSimulationStream, SEGMENT_SEC } from "#/lib/simulation/cctv";
import { listSimulationSensors } from "#/lib/simulation/sensors";
import { getZoneTypeConfig } from "#/routes/(platform)/facility.$id/-helpers/zone-types";

const SOURCES: Record<string, string> = {
  "http-pull": "HTTP Pull",
  "http-push": "HTTP Push (not available yet)",
  simulation: "Simulation",
};

function text(value: unknown): string {
  return typeof value === "string" || typeof value === "number" ? String(value) : "";
}

/** How a device or zone is set up, for people who read it. */
export function deviceProperties(type: string, data: Record<string, unknown>): DetailRow[] {
  const rows: (DetailRow | false)[] = [];

  if (type === "CCTV") {
    const stream = getSimulationStream(data.simulationStream);
    rows.push(
      { label: "Feed", value: stream ? `${stream.label} (simulated)` : "Not set up" },
      { label: "Recordings", value: stream ? `Every ${SEGMENT_SEC} seconds` : "None" },
      Boolean(text(data.streamPath)) && { isCode: true, label: "Stream Path", value: text(data.streamPath) },
      Boolean(text(data.deviceId)) && { isCode: true, label: "Hardware ID", value: text(data.deviceId) },
    );
  }

  if (type === "Sensor") {
    const source = text(data.sensorDataSource) || "simulation";
    const simulated = listSimulationSensors().find(({ deviceId }) => deviceId === data.simulationDeviceId);
    const threshold = Number(data.threshold);
    rows.push(
      { label: "Measures", value: formatLabel(text(data.sensorType) || "unknown") },
      {
        label: "Alert Above",
        value: threshold > 0 ? formatMeasurement(threshold, text(data.unit)) : "Off",
      },
      { label: "Source", value: SOURCES[source] ?? formatLabel(source) },
      source === "simulation" && { label: "Simulated Sensor", value: simulated?.label ?? "Not set up" },
      source === "http-pull" && {
        isCode: true,
        label: "Address",
        value: text(data.pullUrl) || "Not set up",
      },
      Number(data.pollInterval) > 0 && {
        label: "Checked",
        value: `Every ${formatDuration(Number(data.pollInterval))}`,
      },
    );
  }

  if (type === "Signal") {
    rows.push(
      Boolean(text(data.protocol)) && { label: "Protocol", value: formatLabel(text(data.protocol)) },
      Boolean(text(data.strength)) && { label: "Strength", value: `${text(data.strength)}%` },
      Boolean(text(data.frequency)) && { label: "Frequency", value: `${text(data.frequency)} MHz` },
      Boolean(text(data.host)) && {
        isCode: true,
        label: "Host",
        value: [text(data.host), text(data.port)].filter(Boolean).join(":"),
      },
      Boolean(text(data.deviceId)) && { isCode: true, label: "Hardware ID", value: text(data.deviceId) },
    );
  }

  if (type === "Zone") rows.push({ label: "Zone Type", value: getZoneTypeConfig(text(data.zoneType)).label });

  return rows.filter((row) => row !== false);
}
