import { useEffect, useState } from "react";

import { getLatestSensorReading } from "#/lib/functions/sensors";
import type { PlacedItem } from "#/routes/(platform)/facility.$id/-helpers/types";

export interface SensorReadingPanelProps {
  selectedDevice: PlacedItem;
  facilityId?: string;
}

type SensorReading = {
  value: number;
  unit: string;
  status: string;
  batteryPct: number | null;
  signalRssiDbm: number | null;
  secondaryValue: number | null;
  secondaryUnit: string | null;
  timestamp: Date | null;
};

const MIN_POLL_INTERVAL_SEC = 5;

/**
 * Live sensor reading display for a selected Sensor device.
 *
 * Reads the latest sensor reading from the app's database (populated by the
 * monitoring container's sensor polling) and polls at the configured interval.
 * Also shows real-time updates from Observer DO WebSocket events.
 */
export function SensorReadingPanel({ selectedDevice, facilityId }: SensorReadingPanelProps) {
  const { props } = selectedDevice;
  const dataSource = String(props.sensorDataSource ?? "simulation");
  // The editor stores whatever was typed, so an empty or tiny interval must not turn into a request loop.
  const pollInterval = Math.max(MIN_POLL_INTERVAL_SEC, Number(props.pollInterval) || 30) * 1000;
  const threshold = Number(props.threshold ?? 0);
  const unit = String(props.unit ?? "");

  // Use the actual facility device ID for D1 queries
  const deviceId = selectedDevice.id;

  const isPolled = Boolean(facilityId) && (dataSource === "simulation" || dataSource === "http-pull");
  const [latest, setLatest] = useState<{ deviceId: string; reading: SensorReading | null; failed: boolean } | null>(
    null,
  );
  const isCurrent = latest?.deviceId === deviceId;
  const reading = isCurrent ? latest.reading : null;

  useEffect(() => {
    if (!isPolled || !facilityId) return;

    let canceled = false;
    const refresh = async () => {
      try {
        const reading = await getLatestSensorReading({ data: { facilityId, deviceId } });
        if (!canceled) setLatest({ deviceId, reading, failed: false });
      } catch {
        if (!canceled) setLatest({ deviceId, reading: null, failed: true });
      }
    };

    void refresh();
    const timer = setInterval(() => void refresh(), pollInterval);
    return () => {
      canceled = true;
      clearInterval(timer);
    };
  }, [isPolled, facilityId, deviceId, pollInterval]);

  const isAlert = reading !== null && threshold > 0 && reading.value > threshold;

  return (
    <div className="flex flex-col gap-2">
      <h4 className="font-heading text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
        Live Reading
      </h4>

      {dataSource === "simulation" && !facilityId && (
        <div className="flex items-center justify-center rounded-none border border-border bg-muted/40 px-3 py-4">
          <span className="text-[11px] text-muted-foreground">Select a sensor device in Edit mode.</span>
        </div>
      )}

      {isPolled && !isCurrent && (
        <div className="flex items-center justify-center rounded-none border border-border bg-muted/40 px-3 py-4">
          <div className="size-4 animate-spin rounded-full border-2 border-muted-foreground/30 border-t-muted-foreground" />
          <span className="ml-2 text-[11px] text-muted-foreground">Connecting…</span>
        </div>
      )}

      {isPolled && isCurrent && !reading && (
        <div className="flex items-center justify-center rounded-none border border-border bg-muted/40 px-3 py-4 text-center">
          <span className="text-[11px] text-muted-foreground">
            {latest.failed
              ? "Unable to load the reading. Trying again soon."
              : "No readings yet. Start monitoring to collect them."}
          </span>
        </div>
      )}

      {dataSource === "http-push" && (
        <div className="flex items-center justify-center rounded-none border border-border bg-muted/40 px-3 py-4">
          <span className="text-[11px] text-muted-foreground">Waiting for the device to push data.</span>
        </div>
      )}

      {reading && (
        <div className="rounded-none border border-border bg-muted/20 p-3">
          {/* Main value */}
          <div className="flex items-baseline gap-1.5">
            <span className={`text-2xl font-bold tabular-nums ${isAlert ? "text-red-500" : "text-foreground"}`}>
              {reading.value.toFixed(1)}
            </span>
            <span className="text-[11px] text-muted-foreground">{unit || reading.unit}</span>
          </div>

          {/* Status badge */}
          <div className="mt-2 flex items-center gap-2">
            <StatusBadge status={reading.status} />
            {isAlert && (
              <span className="rounded bg-red-500/10 px-1.5 py-0.5 text-[10px] font-medium text-red-700 dark:text-red-400">
                Threshold exceeded
              </span>
            )}
          </div>

          {/* Secondary value */}
          {reading.secondaryValue != null && (
            <p className="mt-1.5 text-[11px] text-muted-foreground">
              Occupancy: <span className="text-foreground/80 tabular-nums">{reading.secondaryValue}</span>
              {reading.secondaryUnit ? ` ${reading.secondaryUnit}` : ""}
            </p>
          )}

          {/* Telemetry metadata */}
          <div className="mt-2 flex gap-3 text-[10px] text-muted-foreground">
            <span>Battery: {reading.batteryPct?.toFixed(0) ?? "—"}%</span>
            <span>Signal: {reading.signalRssiDbm ?? "—"} dBm</span>
          </div>

          {/* Timestamp */}
          {reading.timestamp && (
            <p className="mt-1 text-[10px] text-muted-foreground">{new Date(reading.timestamp).toLocaleString()}</p>
          )}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function StatusBadge({ status }: { status: string }) {
  const colorMap: Record<string, string> = {
    ok: "bg-green-500/10 text-green-700 dark:text-green-400",
    degraded: "bg-amber-500/10 text-amber-700 dark:text-amber-400",
    offline: "bg-red-500/10 text-red-700 dark:text-red-400",
    error: "bg-red-500/10 text-red-700 dark:text-red-400",
  };

  const labelMap: Record<string, string> = {
    ok: "Online",
    degraded: "Degraded",
    offline: "Offline",
    error: "Error",
  };

  return (
    <span
      className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${colorMap[status] ?? "bg-muted text-muted-foreground"}`}
    >
      {labelMap[status] ?? status}
    </span>
  );
}
