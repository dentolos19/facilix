import { SensorReading, useLatestReading } from "#/components/sensor-reading";
import type { DeviceDetail } from "#/lib/functions/facility";

import { DeviceColumns, DeviceShell, DeviceSidebar } from "./device-details";
import { DeviceLogs } from "./device-logs";
import { SensorHistory } from "./sensor-history";

const TABS = [
  { id: "live", label: "Live" },
  { id: "logs", label: "Logs" },
] as const;

export function SensorDeviceDetail({ device }: { device: DeviceDetail }) {
  return (
    <DeviceShell device={device} tabs={TABS}>
      {(activeTab) => (activeTab === "logs" ? <DeviceLogs device={device} /> : <SensorLive device={device} />)}
    </DeviceShell>
  );
}

function SensorLive({ device }: { device: DeviceDetail }) {
  const latest = useLatestReading(device.facilityId, device.id, device.data.pollInterval);
  const threshold = Number(device.data.threshold);
  const unit = latest.reading?.unit ?? (typeof device.data.unit === "string" ? device.data.unit : "");

  return (
    <DeviceColumns aside={<DeviceSidebar device={device} />}>
      <section className="border bg-card p-4 sm:p-6">
        <h2 className="mb-3 font-heading text-sm font-medium">Latest Reading</h2>
        <SensorReading
          {...latest}
          showStatus={false}
          size="lg"
          status={device.status}
          threshold={device.data.threshold}
        />
      </section>
      <section className="border bg-card p-4 sm:p-6">
        <h2 className="font-heading text-sm font-medium">Last 24 Hours</h2>
        <p className="mb-4 text-xs text-muted-foreground">
          The highest reading every 15 minutes.{threshold > 0 ? " The dashed line is the limit." : ""}
        </p>
        <SensorHistory deviceId={device.id} facilityId={device.facilityId} threshold={threshold} unit={unit} />
      </section>
    </DeviceColumns>
  );
}
