import type { DeviceStatus } from "#/lib/monitoring/device-status";
import type { Incident } from "#/lib/monitoring/incidents";
import type { MonitoringSelection } from "#/lib/monitoring/selection";
import type { PlacedItem } from "#/lib/placed-items";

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
  events: Incident[];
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
    <p className="flex h-full items-center justify-center px-6 text-center text-xs text-muted-foreground">
      Select an event to see its evidence, or a device or zone to see how it is doing.
    </p>
  );
}
