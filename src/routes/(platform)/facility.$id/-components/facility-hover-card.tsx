import { type RefObject, useLayoutEffect, useRef } from "react";

import { DeviceStatusBadge } from "#/components/status-indicator";
import { formatCount, formatLabel } from "#/lib/format";
import type { DeviceStatus } from "#/lib/monitoring/device-status";
import { isMonitored } from "#/lib/monitoring/health";
import type { PlacedItem } from "#/routes/(platform)/facility.$id/-helpers/types";
import { getZoneTypeConfig } from "#/routes/(platform)/facility.$id/-helpers/zone-types";

const POINTER_GAP = 12;
const EDGE_MARGIN = 8;

interface FacilityHoverCardProps {
  containerRef: RefObject<HTMLElement | null>;
  item: PlacedItem;
  items: PlacedItem[];
  /** Left out in Edit mode, where nothing is monitored. */
  status?: DeviceStatus;
  x: number;
  y: number;
}

/** Names what the pointer is on, beside the pointer and always inside the map. */
export function FacilityHoverCard({ containerRef, item, items, status, x, y }: FacilityHoverCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const card = cardRef.current;
    const area = containerRef.current?.getBoundingClientRect();
    if (!card || !area) return;
    const place = (pointer: number, size: number, start: number, end: number) => {
      const after = pointer + POINTER_GAP;
      const before = pointer - size - POINTER_GAP;
      return Math.max(start + EDGE_MARGIN, after + size > end - EDGE_MARGIN ? before : after) - start;
    };
    card.style.left = `${place(x, card.offsetWidth, area.left, area.right)}px`;
    card.style.top = `${place(y, card.offsetHeight, area.top, area.bottom)}px`;
  }, [containerRef, item, status, x, y]);

  return (
    <div
      aria-hidden
      className="pointer-events-none absolute z-40 flex max-w-64 flex-col items-start gap-1.5 border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md"
      ref={cardRef}
    >
      <div>
        <p className="font-medium wrap-anywhere">{item.name || item.type}</p>
        <p className="text-muted-foreground">{describe(item, items)}</p>
      </div>
      {status && isMonitored(item.type) ? <DeviceStatusBadge status={status} /> : null}
    </div>
  );
}

function describe(item: PlacedItem, items: PlacedItem[]): string {
  if (item.type === "Zone") {
    const count = items.filter((device) => device.zoneId === item.id).length;
    return `${getZoneTypeConfig(item.props.zoneType).label} zone, ${formatCount(count, "device")}`;
  }
  const kind = item.type === "Sensor" ? `${formatLabel(String(item.props.sensorType ?? ""))} Sensor`.trim() : item.type;
  const zone = item.zoneId ? items.find((candidate) => candidate.id === item.zoneId) : null;
  return zone?.name ? `${kind} in ${zone.name}` : kind;
}
