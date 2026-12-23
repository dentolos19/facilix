import { Link } from "@tanstack/react-router";

import { CameraPlugins } from "#/components/camera-plugins";
import { DetailList } from "#/components/detail-list";
import { SensorReading, useLatestReading } from "#/components/sensor-reading";
import { DeviceStatusBadge, severityStyle, StatusIcon } from "#/components/status-indicator";
import { Button } from "#/components/ui/button";
import { formatRelative } from "#/lib/format";
import type { FacilityEventView } from "#/lib/functions/events";
import { deviceProperties } from "#/lib/monitoring/device-properties";
import type { DeviceStatus } from "#/lib/monitoring/device-status";
import { isMonitored } from "#/lib/monitoring/health";
import { getSimulationStream } from "#/lib/simulation/cctv";
import type { PlacedItem } from "#/routes/(platform)/facility.$id/-helpers/types";

import { CctvPlayer } from "./cctv-player";
import { DetailsPanel, DetailsSection } from "./details-panel";

const MAX_EVENTS = 20;

/** How one device is doing: its live picture or reading, its latest events, and how it is set up. */
export function DeviceDetailsPanel({
  device,
  events,
  facilityId,
  onSelectEvent,
  status,
}: {
  device: PlacedItem;
  events: FacilityEventView[];
  facilityId: string;
  onSelectEvent: (eventId: string) => void;
  status: DeviceStatus;
}) {
  const stream = device.type === "CCTV" ? getSimulationStream(device.props.simulationStream) : undefined;

  return (
    <DetailsPanel
      action={
        <Button asChild size="sm" variant="outline">
          <Link params={{ id: device.id }} to="/device/$id">
            Open {device.type === "CCTV" ? "Camera" : "Device"}
          </Link>
        </Button>
      }
      badge={isMonitored(device.type) ? <DeviceStatusBadge status={status} /> : null}
      subtitle={device.type}
      title={device.name || device.type}
    >
      {device.type === "CCTV" ? (
        <DetailsSection title="Live Feed">
          <CctvPlayer
            key={stream?.name}
            name={device.name || device.type}
            periodSec={stream?.periodSec}
            src={stream?.url}
          />
        </DetailsSection>
      ) : null}
      {device.type === "Sensor" ? (
        <DetailsSection title="Latest Reading">
          <LatestReading device={device} facilityId={facilityId} status={status} />
        </DetailsSection>
      ) : null}

      <section>
        <h3 className="px-4 pt-4 pb-2 font-heading text-xs font-medium">Events</h3>
        {events.length > 0 ? (
          <ul className="divide-y pb-2">
            {events.slice(0, MAX_EVENTS).map((event) => {
              const style = severityStyle(event.severity);
              return (
                <li key={event.id}>
                  <button
                    className="flex w-full items-start gap-2.5 px-4 py-2 text-left text-xs outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset pointer-coarse:min-h-11"
                    onClick={() => onSelectEvent(event.id)}
                    type="button"
                  >
                    <StatusIcon aria-label={style.label} style={style} />
                    <span className="min-w-0">
                      <span className="block leading-snug">{event.message}</span>
                      <span className="text-muted-foreground">{formatRelative(event.lastSeen)}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="px-4 pb-4 text-xs text-muted-foreground">Nothing has happened here in the latest events.</p>
        )}
      </section>

      {device.type === "CCTV" ? (
        <DetailsSection title="Intelligence Plugins">
          <CameraPlugins plugins={device.props.plugins} />
        </DetailsSection>
      ) : null}
      <DetailsSection title="Setup">
        <DetailList rows={deviceProperties(device.type, device.props)} />
      </DetailsSection>
      {device.notes ? (
        <DetailsSection title="Notes">
          <p className="text-xs whitespace-pre-wrap">{device.notes}</p>
        </DetailsSection>
      ) : null}
    </DetailsPanel>
  );
}

function LatestReading({
  device,
  facilityId,
  status,
}: {
  device: PlacedItem;
  facilityId: string;
  status: DeviceStatus;
}) {
  const latest = useLatestReading(facilityId, device.id, device.props.pollInterval);
  return <SensorReading {...latest} showStatus={false} status={status} threshold={device.props.threshold} />;
}
