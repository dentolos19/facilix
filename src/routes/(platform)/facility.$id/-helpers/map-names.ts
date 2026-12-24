import type { PlacedItem } from "#/lib/placed-items";

/** Sizes on screen, in pixels. The width of a letter is an estimate, which is close enough to keep names apart. */
const LETTER_WIDTH = 6;
export const DEVICE_NAME_WIDTH = 140;
const NAME_HEIGHT = 14;
export const ZONE_NAME_GAP = 4;

interface Box {
  bottom: number;
  left: number;
  right: number;
  top: number;
}

interface NamedDevice {
  item: PlacedItem;
  /** Higher is placed first. */
  priority: number;
  /** From the middle of the marker to the top of the name. */
  top: number;
}

function nameWidth(name: string, limit: number): number {
  return Math.min(limit, name.length * LETTER_WIDTH);
}

function overlaps(a: Box, b: Box): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

/**
 * Picks the devices whose names fit on the map without covering a marker or another name, the most important ones
 * first. `markerRadius` is the size of a marker on screen.
 */
export function visibleNames(
  zones: PlacedItem[],
  devices: NamedDevice[],
  scale: number,
  markerRadius: number,
): Set<string> {
  const markers = devices.map(({ item }) => ({
    box: {
      bottom: item.y * scale + markerRadius,
      left: item.x * scale - markerRadius,
      right: item.x * scale + markerRadius,
      top: item.y * scale - markerRadius,
    },
    id: item.id,
  }));
  const taken: Box[] = zones.map((zone) => ({
    bottom: zone.y * scale - ZONE_NAME_GAP,
    left: zone.x * scale,
    right: zone.x * scale + nameWidth(zone.name, zone.width * scale),
    top: zone.y * scale - ZONE_NAME_GAP - NAME_HEIGHT,
  }));
  const visible = new Set<string>();
  for (const { item, top } of [...devices].sort((a, b) => b.priority - a.priority)) {
    const half = nameWidth(item.name, DEVICE_NAME_WIDTH) / 2;
    const box: Box = {
      bottom: item.y * scale + top + NAME_HEIGHT,
      left: item.x * scale - half,
      right: item.x * scale + half,
      top: item.y * scale + top,
    };
    if (taken.some((other) => overlaps(box, other))) continue;
    if (markers.some((marker) => marker.id !== item.id && overlaps(box, marker.box))) continue;
    taken.push(box);
    visible.add(item.id);
  }
  return visible;
}
