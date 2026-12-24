import { Link } from "@tanstack/react-router";
import { ExternalLinkIcon } from "lucide-react";

import { CameraPlugins } from "#/components/camera-plugins";
import { CctvPlayer } from "#/components/cctv-player";
import { DetailList } from "#/components/detail-list";
import { SensorReading, useLatestReading } from "#/components/sensor-reading";
import { DeviceStatusBadge, SeverityLabel } from "#/components/status-indicator";
import { Button } from "#/components/ui/button";
import { formatExact } from "#/lib/format";
import { deviceProperties } from "#/lib/monitoring/device-properties";
import type { DeviceStatus } from "#/lib/monitoring/device-status";
import type { LogSeverity } from "#/lib/monitoring/event-types";
import { isMonitored } from "#/lib/monitoring/health";
import type { Incident } from "#/lib/monitoring/incidents";
import type { PlacedItem } from "#/lib/placed-items";
import { getSimulationStream } from "#/lib/simulation/cctv";
import { cn } from "#/lib/utils";

import { DetailsPanel, DetailsSection } from "./details-panel";

const MAX_EVENTS = 20;

const EVENT_EDGE: Record<LogSeverity, string> = {
  error: "border-destructive",
  info: "border-info",
  warn: "border-warning",
};

/** How one device is doing: its live picture or reading, its latest events, and how it is set up. */
export function DeviceDetailsPanel({
  device,
  events,
  facilityId,
  onSelectEvent,
  status,
}: {
  device: PlacedItem;
  events: Incident[];
  facilityId: string;
  onSelectEvent: (eventId: string) => void;
  status: DeviceStatus;
}) {
  const stream = device.type === "CCTV" ? getSimulationStream(device.props.simulationStream) : undefined;

  return (
    <DetailsPanel
      action={
        <Button asChild size="icon-sm" variant="ghost">
          <Link aria-label={`Open ${device.name || device.type}`} params={{ id: device.id }} to="/device/$id">
            <ExternalLinkIcon />
          </Link>
        </Button>
      }
      badge={isMonitored(device.type) ? <DeviceStatusBadge status={status} /> : null}
      heading="Device Details"
      subtitle={device.type}
      title={device.name || device.type}
    >
      {device.type === "CCTV" ? (
        <DetailsSection isBare title="Live Feed">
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

      <DetailsSection isBare title="Event History">
        {events.length > 0 ? (
          <ul className="flex flex-col gap-1">
            {events.slice(0, MAX_EVENTS).map((event) => (
              <li key={event.id}>
                <button
                  className={cn(
                    "flex w-full flex-col gap-1 border-l-2 px-2.5 py-1.5 text-left text-xs outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11",
                    EVENT_EDGE[event.severity],
                  )}
                  onClick={() => onSelectEvent(event.id)}
                  type="button"
                >
                  <span className="flex flex-wrap items-center gap-1.5">
                    <SeverityLabel severity={event.severity} />
                    <span className="text-[11px] text-muted-foreground">{formatExact(event.lastSeen)}</span>
                  </span>
                  <span className="leading-snug">{event.message}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-muted-foreground">Nothing has happened here in the latest events.</p>
        )}
      </DetailsSection>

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
