import { MousePointerClickIcon } from "lucide-react";

import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "#/components/ui/empty";
import type { FacilityEventView } from "#/lib/functions/events";
import type { DeviceStatus } from "#/lib/monitoring/device-status";
import type { MonitoringSelection } from "#/lib/monitoring/selection";
import type { PlacedItem } from "#/routes/(platform)/facility.$id/-helpers/types";

import { DeviceDetailsPanel } from "./device-details-panel";
import { EventDetailsPanel } from "./event-details-panel";
import { ZoneDetailsPanel } from "./zone-details-panel";

/** The event, device, or zone that is selected. */
export function MonitoringDetailsPanel({
  selection,
  events,
  items,
  statuses,
  facilityId,
  onSelectDevice,
  onSelectEvent,
}: {
  selection: MonitoringSelection;
  events: FacilityEventView[];
  items: PlacedItem[];
  statuses: Record<string, DeviceStatus>;
  facilityId: string;
  onSelectDevice: (deviceId: string) => void;
  onSelectEvent: (eventId: string) => void;
}) {
  if (selection?.kind === "event") {
    const event = events.find((item) => item.id === selection.eventId);
    if (event) return <EventDetailsPanel event={event} key={event.id} onSelectDevice={onSelectDevice} />;
  }

  if (selection?.kind === "device") {
    const device = items.find((item) => item.id === selection.deviceId);
    if (device) {
      return (
        <DeviceDetailsPanel
          device={device}
          events={events.filter((event) => event.deviceId === device.id)}
          facilityId={facilityId}
          key={device.id}
          onSelectEvent={onSelectEvent}
          status={statuses[device.id] ?? "unknown"}
        />
      );
    }
  }

  if (selection?.kind === "zone") {
    const zone = items.find((item) => item.id === selection.zoneId);
    if (zone) {
      return (
        <ZoneDetailsPanel
          devices={items.filter((item) => item.zoneId === zone.id)}
          onSelectDevice={onSelectDevice}
          statuses={statuses}
          zone={zone}
        />
      );
    }
  }

  return (
    <Empty className="h-full border-0">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <MousePointerClickIcon />
        </EmptyMedia>
        <EmptyTitle>Nothing Selected</EmptyTitle>
        <EmptyDescription>
          Select an event to see its evidence, or a device or zone to see how it is doing.
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}
