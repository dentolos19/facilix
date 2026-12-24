import { Link } from "@tanstack/react-router";
import { ExternalLinkIcon } from "lucide-react";

import { Button } from "#/components/ui/button";
import { formatCount } from "#/lib/format";
import type { DeviceStatus } from "#/lib/monitoring/device-status";
import type { PlacedItem } from "#/lib/placed-items";
import { getZoneType } from "#/lib/zone-types";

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
        <Button asChild size="icon-sm" variant="ghost">
          <Link aria-label={`Open ${zone.name || "Zone"}`} params={{ id: zone.id }} to="/device/$id">
            <ExternalLinkIcon />
          </Link>
        </Button>
      }
      heading="Zone Details"
      subtitle={`${getZoneType(zone.props.zoneType).label} zone with ${formatCount(devices.length, "device")}`}
      title={zone.name || "Zone"}
    >
      {zone.notes ? (
        <DetailsSection title="Notes">
          <p className="text-xs whitespace-pre-wrap">{zone.notes}</p>
        </DetailsSection>
      ) : null}
      {devices.length > 0 ? (
        <DetailsSection isBare title="Devices">
          <div className="border">
            <DeviceRows devices={devices} onSelect={onSelectDevice} statuses={statuses} />
          </div>
        </DetailsSection>
      ) : (
        <p className="text-xs text-muted-foreground">
          No devices here. In Edit mode, place a device inside this zone to assign it.
        </p>
      )}
    </DetailsPanel>
  );
}
