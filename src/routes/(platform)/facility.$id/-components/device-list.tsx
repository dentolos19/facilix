import { ChevronRightIcon } from "lucide-react";

import { deviceStatusStyle, StatusIcon, TONE_ORDER, TONE_TEXT } from "#/components/status-indicator";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "#/components/ui/empty";
import { isMonitored } from "#/lib/monitoring/health";
import type { PlacedItem } from "#/lib/placed-items";
import { cn } from "#/lib/utils";

interface DeviceRowsProps {
  devices: PlacedItem[];
  onSelect: (id: string) => void;
  selectedId?: string | null;
  /** Left out in Edit mode, where nothing is monitored. */
  statuses?: Record<string, string>;
  zoneNames?: ReadonlyMap<string, string>;
}

/** Devices as rows, with the ones that need attention first. */
export function DeviceRows({ devices, onSelect, selectedId, statuses, zoneNames }: DeviceRowsProps) {
  /** Zones and signals are not monitored, so they have no status to show. */
  const styleOf = ({ id, type }: PlacedItem) =>
    statuses && isMonitored(type) ? deviceStatusStyle(statuses[id] ?? "unknown") : null;
  const rank = (device: PlacedItem) => TONE_ORDER[styleOf(device)?.tone ?? "ok"];
  const sorted = [...devices].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));

  return (
    <ul className="divide-y">
      {sorted.map((device) => {
        const style = styleOf(device);
        const isSelected = device.id === selectedId;
        return (
          <li key={device.id}>
            <button
              aria-pressed={isSelected}
              className={cn(
                "relative flex min-h-12 w-full items-center gap-2.5 px-4 py-2 text-left outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                isSelected && "bg-accent",
              )}
              onClick={() => onSelect(device.id)}
              type="button"
            >
              {isSelected ? <span className="absolute inset-y-0 left-0 w-0.5 bg-foreground" /> : null}
              {style ? <StatusIcon style={style} /> : statuses ? <span className="size-4 shrink-0" /> : null}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium md:text-xs">{device.name || device.type}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {device.type}
                  {device.zoneId && zoneNames?.has(device.zoneId) ? ` in ${zoneNames.get(device.zoneId)}` : null}
                </span>
              </span>
              {style ? <span className={cn("shrink-0 text-xs", TONE_TEXT[style.tone])}>{style.label}</span> : null}
              <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Every device and zone of the facility, which is also how keyboards and screen readers reach the map. */
export function DeviceList({
  items,
  onSelect,
  selectedId,
  statuses,
}: {
  items: PlacedItem[];
  onSelect: (id: string) => void;
  selectedId: string | null;
  /** Left out in Edit mode, where nothing is monitored. */
  statuses?: Record<string, string>;
}) {
  const zones = items.filter((item) => item.type === "Zone");
  const devices = items.filter((item) => item.type !== "Zone");
  const zoneNames = new Map(zones.map((zone) => [zone.id, zone.name]));

  if (items.length === 0) {
    return (
      <Empty className="border-0 py-10">
        <EmptyHeader>
          <EmptyTitle>No Devices Yet</EmptyTitle>
          <EmptyDescription>Edit the layout to add cameras and sensors.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  return (
    <div className="flex flex-col">
      <DeviceRows
        devices={devices}
        onSelect={onSelect}
        selectedId={selectedId}
        statuses={statuses}
        zoneNames={zoneNames}
      />
      {zones.length > 0 ? (
        <>
          <h3 className="border-y bg-muted/40 px-4 py-2 text-xs font-medium text-muted-foreground">Zones</h3>
          <DeviceRows devices={zones} onSelect={onSelect} selectedId={selectedId} />
        </>
      ) : null}
    </div>
  );
}
