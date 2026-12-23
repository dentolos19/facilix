import type { FacilityEventView } from "#/lib/functions/events";
import type { MonitoringSelection } from "#/lib/monitoring/selection";
import type { PlacedItem } from "#/routes/(platform)/facility.$id/-helpers/types";

import { DeviceDetailsPanel } from "./device-details-panel";
import { EventDetailsPanel } from "./event-details-panel";
import { ZoneDetailsPanel } from "./zone-details-panel";

export function MonitoringDetailsPanel({
  selection,
  events,
  incidentEvents,
  devices,
  facilityId,
  onSelectDevice,
}: {
  selection: MonitoringSelection;
  events: FacilityEventView[];
  incidentEvents: FacilityEventView[];
  devices: PlacedItem[];
  facilityId: string;
  onSelectDevice: (deviceId: string) => void;
}) {
  if (selection?.kind === "event") {
    const event = incidentEvents.find((item) => item.id === selection.eventId);
    if (event) {
      return <EventDetailsPanel event={event} />;
    }
  }

  if (selection?.kind === "device") {
    return (
      <DeviceDetailsPanel
        events={events}
        facilityId={facilityId}
        selectedDevice={devices.find((item) => item.id === selection.deviceId) ?? null}
        selectedDeviceId={selection.deviceId}
      />
    );
  }

  if (selection?.kind === "zone") {
    return (
      <ZoneDetailsPanel
        devices={devices}
        onSelectDevice={onSelectDevice}
        selectedZone={devices.find((item) => item.id === selection.zoneId && item.type === "Zone") ?? null}
      />
    );
  }

  return (
    <div className="flex h-full items-center justify-center px-6 text-center text-[11px] text-muted-foreground">
      Select an event to inspect its evidence, or select a device or zone to view its operational details.
    </div>
  );
}
