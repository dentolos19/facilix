import type { FacilityEventView } from "#/lib/functions/events";
import type { DeviceStatus } from "#/lib/monitoring/device-status";
import type { MonitoringSelection } from "#/lib/monitoring/selection";
import type { MonitoringStatus } from "#/lib/monitoring/types";
import type { PlacedItem } from "#/routes/(platform)/facility.$id/-helpers/types";

import { DeviceDetailsPanel } from "./device-details-panel";
import { EventDetailsPanel } from "./event-details-panel";
import { FacilityOverviewPanel } from "./facility-overview-panel";
import { ZoneDetailsPanel } from "./zone-details-panel";

/** The event, device, or zone that is selected, or the whole facility when nothing is. */
export function MonitoringDetailsPanel({
  selection,
  events,
  items,
  statuses,
  facilityId,
  monitoringStatus,
  name,
  onSelectDevice,
  onSelectEvent,
}: {
  selection: MonitoringSelection;
  events: FacilityEventView[];
  items: PlacedItem[];
  statuses: Record<string, DeviceStatus>;
  facilityId: string;
  monitoringStatus: MonitoringStatus;
  name: string;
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
    <FacilityOverviewPanel
      items={items}
      monitoringStatus={monitoringStatus}
      name={name}
      onSelectDevice={onSelectDevice}
      statuses={statuses}
    />
  );
}
