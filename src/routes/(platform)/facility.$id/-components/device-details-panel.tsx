import { useNavigate } from "@tanstack/react-router";
import { ExternalLinkIcon, ShieldAlertIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { ScrollArea } from "#/components/ui/scroll-area";
import type { FacilityEventView } from "#/lib/functions/events";
import type { SensorReadingRow } from "#/lib/functions/sensors";
import { getLatestSensorReading } from "#/lib/functions/sensors";
import { getPlugin, normalizePlugins } from "#/lib/monitoring/plugins";
import { getSimulationStream } from "#/lib/simulation/cctv";
import type { PlacedItem } from "#/routes/(platform)/facility.$id/-helpers/types";

import { CctvPlayer } from "./cctv-player";
import { EventSeverityBadge } from "./global-events-panel";
import { SensorReadingPanel } from "./sensor-reading-panel";

const STATUS_STYLES: Record<string, { bg: string; dot: string }> = {
  online: { bg: "bg-green-500/10 text-green-800 dark:text-green-400", dot: "bg-green-500" },
  degraded: { bg: "bg-amber-500/10 text-amber-700 dark:text-amber-400", dot: "bg-amber-500" },
  error: { bg: "bg-red-500/10 text-red-700 dark:text-red-400", dot: "bg-red-500" },
  offline: { bg: "bg-red-500/10 text-red-700 dark:text-red-400", dot: "bg-red-500" },
};

function StatusBadge({ status }: { status: string }) {
  const style = STATUS_STYLES[status] ?? { bg: "bg-muted text-muted-foreground", dot: "bg-muted-foreground/50" };
  return (
    <span
      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium uppercase ${style.bg}`}
    >
      <span className={`size-1.5 rounded-full ${style.dot}`} />
      {status}
    </span>
  );
}

/**
 * Compact intelligence plugins section for CCTV devices in the monitoring panel.
 */
function CctvIntelligencePluginsSection({ device }: { device: PlacedItem }) {
  const configs = normalizePlugins(device.props.plugins);
  const installed = configs
    .map((c) => ({ config: c, plugin: getPlugin(c.pluginId) }))
    .filter(
      (
        entry,
      ): entry is {
        config: ReturnType<typeof normalizePlugins>[number];
        plugin: NonNullable<ReturnType<typeof getPlugin>>;
      } => entry.plugin !== undefined,
    );

  if (installed.length === 0) return null;

  return (
    <div className="flex flex-col gap-2">
      <h4 className="font-heading text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
        Intelligence Plugins
      </h4>
      <div className="flex flex-col gap-1.5">
        {installed.map(({ config, plugin }) => {
          const isDetection =
            plugin.kind === "workflow-object-detection" && config.kind === "workflow-object-detection";
          const detConfig = isDetection ? config : null;

          return (
            <div
              className="flex items-center justify-between gap-2 rounded-none border border-border bg-muted/20 p-2"
              key={plugin.id}
            >
              <div className="flex min-w-0 items-center gap-1.5">
                <ShieldAlertIcon className="mt-0.5 size-3 shrink-0 text-muted-foreground" />
                <div className="min-w-0">
                  <p className="truncate text-[11px] font-medium text-foreground/80">{plugin.name}</p>
                  <p className="font-mono text-[8px] text-muted-foreground uppercase">{plugin.category} · vision</p>
                  {isDetection && detConfig && (
                    <p className="text-[9px] text-muted-foreground">
                      {(detConfig.alerts?.length ?? 0) > 0
                        ? `${detConfig.alerts.length} alert rule(s)`
                        : "No alerts configured."}
                    </p>
                  )}
                  {plugin.kind === "segment-understanding" && config.kind === "segment-understanding" && (
                    <p className="text-[9px] text-muted-foreground">
                      {(config.alerts?.length ?? 0) > 0
                        ? `${config.alerts.length} scene rule(s)`
                        : "Using operational review."}
                    </p>
                  )}
                </div>
              </div>
              <span
                className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-medium ${
                  config.enabled
                    ? "bg-green-500/10 text-green-800 dark:text-green-400"
                    : "bg-muted text-muted-foreground"
                }`}
              >
                {config.enabled ? "On" : "Off"}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Device properties info row for use inside the monitoring panel.
 */
function PropRow({ label, value, monospace }: { label: string; value: string; monospace?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-2">
      <dt className="shrink-0 text-[10px] text-muted-foreground">{label}</dt>
      <dd
        className={
          monospace
            ? "text-right font-mono text-[10px] break-all text-foreground/70"
            : "text-right text-[10px] break-words text-foreground/70"
        }
      >
        {value}
      </dd>
    </div>
  );
}

/** Derive a device-level status string from a sensor reading. */
function deriveSensorDeviceStatus(reading: SensorReadingRow | null): string | null {
  if (!reading) return null;
  switch (reading.status) {
    case "ok":
      return "online";
    case "degraded":
      return "degraded";
    case "offline":
      return "offline";
    case "error":
      return "error";
    default:
      return reading.status;
  }
}

/** Individual log entries for a single selected device (monitoring right panel). */
export function DeviceDetailsPanel({
  events,
  selectedDeviceId,
  selectedDevice,
  facilityId,
}: {
  events: FacilityEventView[];
  selectedDeviceId: string | null;
  selectedDevice?: PlacedItem | null;
  facilityId?: string;
}) {
  const deviceEvents = useMemo(
    () => (selectedDeviceId ? events.filter((event) => event.deviceId === selectedDeviceId) : []),
    [events, selectedDeviceId],
  );

  const navigate = useNavigate();
  const isCCTV = selectedDevice?.type === "CCTV";
  const isSensor = selectedDevice?.type === "Sensor";
  const simulationStream = isCCTV ? getSimulationStream(selectedDevice.props.simulationStream) : undefined;

  // Fetch the latest sensor reading for sensor devices to determine real status
  const sensorReadingKey = isSensor && facilityId && selectedDevice ? `${facilityId}:${selectedDevice.id}` : "";
  const [sensorReadingState, setSensorReadingState] = useState<{
    key: string;
    loading: boolean;
    reading: SensorReadingRow | null;
  }>({ key: "", loading: false, reading: null });
  const sensorReading = sensorReadingState.key === sensorReadingKey ? sensorReadingState.reading : null;
  const readingLoading = sensorReadingState.key === sensorReadingKey && sensorReadingState.loading;

  useEffect(() => {
    if (!isSensor || !facilityId || !selectedDevice) return;

    let cancelled = false;
    const load = async () => {
      setSensorReadingState({ key: sensorReadingKey, loading: true, reading: null });
      try {
        const result = await getLatestSensorReading({ data: { facilityId, deviceId: selectedDevice.id } });
        if (!cancelled) setSensorReadingState({ key: sensorReadingKey, loading: false, reading: result });
      } catch {
        // Sensor reading unavailable — keep existing status
      } finally {
        if (!cancelled) {
          setSensorReadingState((current) => ({ ...current, loading: false }));
        }
      }
    };
    void load();

    return () => {
      cancelled = true;
    };
  }, [isSensor, facilityId, selectedDevice, sensorReadingKey]);

  // Derive the real device status
  const deviceStatus = isSensor
    ? (deriveSensorDeviceStatus(sensorReading) ?? selectedDevice?.status ?? "unknown")
    : (selectedDevice?.status ?? "unknown");

  return (
    <ScrollArea className="h-full">
      <div className="flex flex-col gap-2 p-4">
        <h3 className="shrink-0 font-heading text-xs font-medium tracking-wider text-muted-foreground uppercase">
          Device Details
        </h3>

        {!selectedDeviceId && (
          <div className="flex flex-1 items-center justify-center px-2 text-center">
            <span className="text-[11px] text-muted-foreground">Click an IoT device on the map to view its events</span>
          </div>
        )}

        {selectedDeviceId && deviceEvents.length === 0 && !selectedDevice && (
          <div className="flex flex-1 items-center justify-center">
            <span className="text-[11px] text-muted-foreground">No events for this device</span>
          </div>
        )}

        {selectedDevice && (
          <div className="flex flex-col gap-2">
            {/* Device summary with properties */}
            <div className="rounded-none border border-border bg-muted/20 p-2">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-xs font-medium text-foreground">{selectedDevice.name}</p>
                  <p className="text-[11px] text-muted-foreground">Type: {selectedDevice.type}</p>
                  <div className="mt-1 flex items-center gap-1.5">
                    <span className="text-[11px] text-muted-foreground">Status:</span>
                    {readingLoading ? (
                      <span className="text-[10px] text-muted-foreground">Loading…</span>
                    ) : (
                      <StatusBadge status={deviceStatus} />
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    aria-label="View device details"
                    className="flex size-6 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted/40 hover:text-foreground"
                    onClick={() => navigate({ to: "/device/$id", params: { id: selectedDevice.id } })}
                  >
                    <ExternalLinkIcon className="size-3.5" />
                  </button>
                </div>
              </div>

              {/* Inline properties */}
              {(() => {
                const props = selectedDevice.props;
                if (!props) return null;

                if (selectedDevice.type === "CCTV") {
                  const videoSource = String(props.videoSource ?? "simulation");
                  const streamName = String(props.simulationStream ?? "");
                  const streamUrl = String(props.streamUrl ?? "");
                  const streamPath = String(props.streamPath ?? "");
                  const deviceId = String(props.deviceId ?? "");
                  const raw = props.capture;
                  const capture: {
                    segments?: { enabled?: boolean; intervalSec?: number; durationSec?: number };
                  } = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as typeof capture) : {};
                  const segments = { enabled: true, intervalSec: 30, durationSec: 30, ...capture.segments };

                  return (
                    <dl className="mt-2 flex flex-col gap-1.5 border-t border-border/50 pt-2">
                      <PropRow label="Video Source" value={videoSource} />
                      {streamName && videoSource === "simulation" && (
                        <PropRow label="Simulation Stream" monospace value={streamName} />
                      )}
                      {streamUrl && videoSource !== "simulation" && (
                        <PropRow label="Stream URL" monospace value={streamUrl} />
                      )}
                      {streamPath && <PropRow label="Stream Path" monospace value={streamPath} />}
                      {deviceId && <PropRow label="Device ID" monospace value={deviceId} />}
                      <PropRow
                        label="Segment Duration"
                        value={segments.enabled ? `${segments.durationSec ?? 30}s` : "Off"}
                      />
                    </dl>
                  );
                }

                if (selectedDevice.type === "Sensor") {
                  const sensorDataSource = String(props.sensorDataSource ?? "simulation");
                  const sensorType = String(props.sensorType ?? "unknown");
                  const simulationDeviceId = String(props.simulationDeviceId ?? "");
                  const pullUrl = String(props.pullUrl ?? "");
                  const pollInterval = String(props.pollInterval ?? "");
                  const payloadFormat = String(props.payloadFormat ?? "facilix");
                  const unit = String(props.unit ?? "");
                  const threshold = String(props.threshold ?? "");

                  return (
                    <dl className="mt-2 flex flex-col gap-1.5 border-t border-border/50 pt-2">
                      <PropRow label="Sensor Type" value={sensorType} />
                      <PropRow label="Data Source" value={sensorDataSource} />
                      {sensorDataSource === "simulation" && simulationDeviceId && (
                        <PropRow label="Simulation Device" monospace value={simulationDeviceId} />
                      )}
                      {sensorDataSource === "http-pull" && pullUrl && (
                        <PropRow label="Pull URL" monospace value={pullUrl} />
                      )}
                      {threshold && unit && <PropRow label="Threshold" value={`${threshold}${unit}`} />}
                      {pollInterval && <PropRow label="Poll Interval" value={`${pollInterval}s`} />}
                      <PropRow label="Payload Format" value={payloadFormat} />
                    </dl>
                  );
                }

                return null;
              })()}
            </div>

            {/* Intelligence plugins (CCTV only) */}
            {isCCTV && <CctvIntelligencePluginsSection device={selectedDevice} />}

            {/* Video feed for CCTVs */}
            {isCCTV && (
              <div className="flex flex-col gap-2">
                <h4 className="font-heading text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
                  Live Feed
                </h4>
                <CctvPlayer
                  key={simulationStream?.name}
                  periodSec={simulationStream?.periodSec}
                  src={simulationStream?.url}
                  streamName={simulationStream?.name}
                />
                {simulationStream && (
                  <p className="text-[10px] text-muted-foreground">{simulationStream.label} (simulated)</p>
                )}
              </div>
            )}

            {/* Sensor readings */}
            {isSensor && selectedDevice && (
              <SensorReadingPanel facilityId={facilityId} selectedDevice={selectedDevice} />
            )}

            {/* Log entries (not applicable to zones) */}
            {selectedDevice.type !== "Zone" && (
              <div className="flex flex-col gap-2">
                <h4 className="font-heading text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
                  Event History
                </h4>
                {deviceEvents.length > 0 ? (
                  <div className="flex flex-col gap-1">
                    {deviceEvents.map((event) => (
                      <div
                        className="flex flex-col gap-0.5 rounded-none border-l-2 px-2.5 py-1.5 text-[11px] leading-relaxed"
                        key={event.id}
                        style={{
                          borderLeftColor:
                            event.severity === "error" ? "#ef4444" : event.severity === "warn" ? "#f59e0b" : "#22c55e",
                        }}
                      >
                        <div className="flex items-center gap-1.5">
                          <EventSeverityBadge severity={event.severity} />
                          <span className="text-muted-foreground">
                            {new Date(event.createdAt).toLocaleTimeString()}
                          </span>
                        </div>
                        <span className="text-foreground/80">{event.message}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] leading-snug text-muted-foreground">
                    No events recorded for this device yet. Events appear here when the sensor triggers alerts or state
                    changes.
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </ScrollArea>
  );
}
