import { DEVICE_STATUS, StatusIcon, TONE_ORDER } from "#/components/status-indicator";
import { formatCount } from "#/lib/format";
import type { DeviceStatus } from "#/lib/monitoring/device-status";
import { isMonitored } from "#/lib/monitoring/health";
import type { MonitoringStatus } from "#/lib/monitoring/types";
import type { PlacedItem } from "#/routes/(platform)/facility.$id/-helpers/types";

import { DetailsPanel, DetailsSection } from "./details-panel";
import { DeviceRows } from "./device-list";

const SETUP_STEPS = [
  "Edit the layout, and add zones, cameras, and sensors.",
  "Choose a video feed for each camera.",
  "Start monitoring to record readings, video, and alerts.",
];

/** How the whole facility is doing, while no event, device, or zone is selected. */
export function FacilityOverviewPanel({
  items,
  monitoringStatus,
  name,
  onSelectDevice,
  statuses,
}: {
  items: PlacedItem[];
  monitoringStatus: MonitoringStatus;
  name: string;
  onSelectDevice: (deviceId: string) => void;
  statuses: Record<string, DeviceStatus>;
}) {
  const zones = items.filter(({ type }) => type === "Zone");
  const devices = items.filter(({ type }) => type !== "Zone");
  const statusOf = ({ id }: PlacedItem) => statuses[id] ?? "unknown";
  const monitored = devices.filter(({ type }) => isMonitored(type));
  const urgent = monitored.filter((device) => ["critical", "warning"].includes(DEVICE_STATUS[statusOf(device)].tone));
  const counts = Object.entries(DEVICE_STATUS)
    .map(([status, style]) => ({ count: monitored.filter((device) => statusOf(device) === status).length, style }))
    .filter(({ count }) => count > 0)
    .sort((a, b) => TONE_ORDER[a.style.tone] - TONE_ORDER[b.style.tone]);

  return (
    <DetailsPanel
      subtitle={`${formatCount(zones.length, "zone")}, ${formatCount(devices.length, "device")}`}
      title={name}
    >
      {items.length === 0 ? (
        <DetailsSection title="Set Up This Facility">
          <ol className="flex list-decimal flex-col gap-2 pl-4 text-xs text-muted-foreground">
            {SETUP_STEPS.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </DetailsSection>
      ) : monitoringStatus === "stopped" ? (
        <DetailsSection title="Monitoring Is Off">
          <p className="text-xs text-muted-foreground">
            Nothing checks the cameras and sensors, and no events are recorded until you start monitoring.
          </p>
        </DetailsSection>
      ) : null}
      {counts.length > 0 ? (
        <DetailsSection title="Device Status">
          <dl className="flex flex-col gap-2 text-xs">
            {counts.map(({ count, style }) => (
              <div className="flex items-center gap-2" key={style.label}>
                <StatusIcon style={style} />
                <dt className="flex-1">{style.label}</dt>
                <dd className="font-mono tabular-nums">{count}</dd>
              </div>
            ))}
          </dl>
        </DetailsSection>
      ) : null}
      {urgent.length > 0 ? (
        <section>
          <h3 className="px-4 pt-4 pb-1 font-heading text-xs font-medium">Needs Attention</h3>
          <DeviceRows
            devices={urgent}
            onSelect={onSelectDevice}
            statuses={statuses}
            zoneNames={new Map(zones.map((zone) => [zone.id, zone.name]))}
          />
        </section>
      ) : null}
      {items.length > 0 ? (
        <p className="p-4 text-xs text-muted-foreground">
          Select an event to see its evidence, or a device or zone to see how it is doing.
        </p>
      ) : null}
    </DetailsPanel>
  );
}
