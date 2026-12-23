import { ActivityIcon, BatteryIcon, WifiIcon } from "lucide-react";
import { useEffect, useState } from "react";

import type { DeviceDetail } from "#/lib/functions/facility";
import { getLatestSensorReading } from "#/lib/functions/sensors";
import { Route as DeviceRoute } from "#/routes/(platform)/device.$id/index";

import { DeviceDetailShell, DeviceInformationCard, DevicePropertiesCard } from "./device-details";
import { DeviceLogs } from "./device-logs";

const TABS = [
  { id: "live", label: "Live" },
  { id: "logs", label: "Logs" },
];

export function SensorDeviceDetail({ device }: { device: DeviceDetail }) {
  const sensorDataSource = String(device.data.sensorDataSource ?? "simulation");
  const threshold = Number(device.data.threshold ?? 50);
  const unit = String(device.data.unit ?? "");
  const deviceId = device.id;
  const facilityId = device.facilityId;

  const [reading, setReading] = useState<{
    value: number;
    unit: string;
    status: string;
    batteryPct: number | null;
    signalRssiDbm: number | null;
    secondaryValue: number | null;
    secondaryUnit: string | null;
    timestamp: Date | null;
  } | null>(null);
  const [loadingState, setLoading] = useState(true);
  const { tab } = DeviceRoute.useSearch();
  const navigate = DeviceRoute.useNavigate();
  const activeTab = TABS.some((t) => t.id === tab) ? tab! : "live";

  const setActiveTab = (id: string) => {
    navigate({ search: { tab: id === "live" ? undefined : id }, replace: true });
  };

  // Fetch latest reading on mount and poll every 10s
  useEffect(() => {
    if (!facilityId) {
      return;
    }

    let cancelled = false;

    async function load() {
      try {
        const result = await getLatestSensorReading({ data: { facilityId, deviceId } });
        if (!cancelled) {
          setReading(result);
        }
      } catch {
        // Keep the last reading; the next poll may succeed.
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();
    const interval = setInterval(() => void load(), 10_000);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [facilityId, deviceId]);

  const loading = Boolean(facilityId) && loadingState;

  const sensorStatus =
    reading?.status === "ok"
      ? "online"
      : reading?.status === "degraded"
        ? "degraded"
        : reading?.status === "offline"
          ? "offline"
          : reading?.status === "error"
            ? "error"
            : undefined;

  return (
    <DeviceDetailShell
      activeTab={activeTab}
      device={device}
      onTabChange={setActiveTab}
      status={sensorStatus}
      subtitle={
        <>
          {device.facilityName} &middot; {String(device.data.sensorType ?? "Sensor")}
        </>
      }
      tabs={TABS}
    >
      {activeTab === "live" && (
        <SensorLiveTab
          device={device}
          loading={loading}
          reading={reading}
          sensorDataSource={sensorDataSource}
          threshold={threshold}
          unit={unit}
        />
      )}
      {activeTab === "logs" && <DeviceLogs device={device} />}
    </DeviceDetailShell>
  );
}

function SensorLiveTab({
  device,
  loading,
  reading,
  sensorDataSource,
  threshold,
  unit,
}: {
  device: DeviceDetail;
  loading: boolean;
  reading: {
    value: number;
    unit: string;
    status: string;
    batteryPct: number | null;
    signalRssiDbm: number | null;
    secondaryValue: number | null;
    secondaryUnit: string | null;
    timestamp: Date | null;
  } | null;
  sensorDataSource: string;
  threshold: number;
  unit: string;
}) {
  const isAboveThreshold = reading !== null && threshold > 0 && reading.value > threshold;

  const sensorType = String(device.data.sensorType ?? "unknown");
  const simulationDeviceId = String(device.data.simulationDeviceId ?? "");
  const pullUrl = String(device.data.pullUrl ?? "");
  const pollInterval = String(device.data.pollInterval ?? "");
  const payloadFormat = String(device.data.payloadFormat ?? "facilix");

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 lg:flex-row">
      <main className="flex min-h-0 flex-1 flex-col gap-4">
        {loading ? (
          <div className="flex h-full items-center justify-center rounded-none border border-border bg-muted/20">
            <div className="size-5 animate-spin rounded-full border-2 border-muted-foreground/30 border-t-muted-foreground" />
          </div>
        ) : (
          <>
            <div className="min-h-0 flex-1 rounded-none border border-border bg-muted/20 p-4">
              <div className="flex h-full flex-col justify-between gap-4">
                <div className="flex items-baseline gap-2">
                  <span
                    className={`text-4xl font-light tabular-nums ${
                      isAboveThreshold ? "text-red-500" : "text-foreground"
                    }`}
                  >
                    {reading ? reading.value.toFixed(1) : "—"}
                  </span>
                  <span className="text-lg text-muted-foreground">{unit}</span>
                </div>
                {!reading && (
                  <p className="text-xs text-muted-foreground">No readings yet. Start monitoring to collect them.</p>
                )}
                {reading?.secondaryValue != null && (
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {reading.secondaryValue.toFixed(1)} {reading.secondaryUnit ?? ""}
                  </p>
                )}
                {isAboveThreshold && (
                  <p className="mt-2 text-[11px] font-medium text-red-500">
                    Above threshold ({threshold}
                    {unit})
                  </p>
                )}
                {reading?.timestamp && (
                  <p className="mt-2 text-[10px] text-muted-foreground">
                    Last updated: {new Date(reading.timestamp).toLocaleString()}
                  </p>
                )}
              </div>
            </div>

            <div className="grid shrink-0 grid-cols-3 gap-3">
              <div className="rounded-none border border-border bg-muted/20 p-3">
                <div className="flex items-center gap-1.5 text-muted-foreground">
                  <BatteryIcon className="size-3" />
                  <span className="text-[10px] font-medium uppercase">Battery</span>
                </div>
                <p className="mt-1 text-sm font-medium text-foreground/80 tabular-nums">
                  {reading?.batteryPct == null ? "—" : `${reading.batteryPct.toFixed(0)}%`}
                </p>
              </div>
              <div className="rounded-none border border-border bg-muted/20 p-3">
                <div className="flex items-center gap-1.5 text-muted-foreground">
                  <WifiIcon className="size-3" />
                  <span className="text-[10px] font-medium uppercase">Signal</span>
                </div>
                <p className="mt-1 text-sm font-medium text-foreground/80 tabular-nums">
                  {reading?.signalRssiDbm == null ? "—" : `${reading.signalRssiDbm} dBm`}
                </p>
              </div>
              <div className="rounded-none border border-border bg-muted/20 p-3">
                <div className="flex items-center gap-1.5 text-muted-foreground">
                  <ActivityIcon className="size-3" />
                  <span className="text-[10px] font-medium uppercase">Status</span>
                </div>
                <p className="mt-1 text-sm font-medium text-foreground/80">{reading?.status ?? "unknown"}</p>
              </div>
            </div>
          </>
        )}
      </main>

      <aside className="flex h-fit max-h-full w-full shrink-0 flex-col gap-3 overflow-y-auto lg:w-80">
        <DeviceInformationCard device={device} />
        <DevicePropertiesCard
          properties={[
            { label: "Sensor Type", value: sensorType },
            { label: "Data Source", value: sensorDataSource },
            { label: "Reading Status", value: reading?.status ?? "unknown" },
            { label: "Threshold", value: `${threshold}${unit}` },
            ...(sensorDataSource === "simulation" && simulationDeviceId
              ? [{ label: "Simulation Device", value: simulationDeviceId, monospace: true }]
              : []),
            ...(sensorDataSource === "http-pull" && pullUrl
              ? [{ label: "Pull URL", value: pullUrl, monospace: true }]
              : []),
            ...(pollInterval ? [{ label: "Poll Interval", value: `${pollInterval}s` }] : []),
            { label: "Payload Format", value: payloadFormat },
          ]}
        />
      </aside>
    </div>
  );
}
