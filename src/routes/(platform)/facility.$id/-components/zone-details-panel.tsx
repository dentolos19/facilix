import { Link } from "@tanstack/react-router";

import { Button } from "#/components/ui/button";
import { formatCount } from "#/lib/format";
import type { DeviceStatus } from "#/lib/monitoring/device-status";
import type { PlacedItem } from "#/routes/(platform)/facility.$id/-helpers/types";
import { getZoneTypeConfig } from "#/routes/(platform)/facility.$id/-helpers/zone-types";

import { DetailsPanel, DetailsSection } from "./details-panel";
import { DeviceRows } from "./device-list";

export function ZoneDetailsPanel({
  devices,
  onSelectDevice,
  statuses,
  zone,
}: {
  devices: PlacedItem[];
  onSelectDevice: (deviceId: string) => void;
  statuses: Record<string, DeviceStatus>;
  zone: PlacedItem;
}) {
  return (
    <DetailsPanel
      action={
        <Button asChild size="sm" variant="outline">
          <Link params={{ id: zone.id }} to="/device/$id">
            Open Zone
          </Link>
        </Button>
      }
      subtitle={`${getZoneTypeConfig(zone.props.zoneType).label} zone with ${formatCount(devices.length, "device")}`}
      title={zone.name || "Zone"}
    >
      {zone.notes ? (
        <DetailsSection title="Notes">
          <p className="text-xs whitespace-pre-wrap">{zone.notes}</p>
        </DetailsSection>
      ) : null}
      {devices.length > 0 ? (
        <section>
          <h3 className="px-4 pt-4 pb-1 font-heading text-xs font-medium">Devices</h3>
          <DeviceRows devices={devices} onSelect={onSelectDevice} statuses={statuses} />
        </section>
      ) : (
        <p className="p-4 text-xs text-muted-foreground">
          No devices here. In Edit mode, place a device inside this zone to assign it.
        </p>
      )}
    </DetailsPanel>
  );
}
