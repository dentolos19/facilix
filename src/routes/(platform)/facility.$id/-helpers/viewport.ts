import type { PlacedItem } from "#/lib/placed-items";

/** Where the map sits on screen: a map point is at `x + point * scale`. */
export interface Viewport {
  scale: number;
  x: number;
  y: number;
}

interface Point {
  x: number;
  y: number;
}

interface Size {
  height: number;
  width: number;
}

export const MAX_SCALE = 4;
export const MIN_SCALE = 0.1;
/** A small layout keeps its own size instead of filling the screen with two devices. */
const MAX_FIT_SCALE = 1.5;
const FIT_PADDING = 40;

function clampScale(scale: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
}

/** The rectangle that holds every item. Zones start at their corner, and devices sit around their center. */
export function layoutBounds(items: PlacedItem[]): (Point & Size) | null {
  if (items.length === 0) return null;
  const left = items.map((item) => (item.type === "Zone" ? item.x : item.x - item.width / 2));
  const top = items.map((item) => (item.type === "Zone" ? item.y : item.y - item.height / 2));
  const x = Math.min(...left);
  const y = Math.min(...top);
  return {
    height: Math.max(...items.map((item, index) => top[index] + item.height)) - y,
    width: Math.max(...items.map((item, index) => left[index] + item.width)) - x,
    x,
    y,
  };
}

/** Shows the whole layout in the middle of the screen. */
export function fitViewport(items: PlacedItem[], size: Size): Viewport {
  const bounds = layoutBounds(items);
  if (!bounds) return { scale: 1, x: 0, y: 0 };
  const padding = Math.min(FIT_PADDING, size.width * 0.08, size.height * 0.08);
  const scale = clampScale(
    Math.min(
      (size.width - padding * 2) / Math.max(1, bounds.width),
      (size.height - padding * 2) / Math.max(1, bounds.height),
      MAX_FIT_SCALE,
    ),
  );
  return {
    scale,
    x: size.width / 2 - (bounds.x + bounds.width / 2) * scale,
    y: size.height / 2 - (bounds.y + bounds.height / 2) * scale,
  };
}

export function toMapPoint(viewport: Viewport, point: Point): Point {
  return { x: (point.x - viewport.x) / viewport.scale, y: (point.y - viewport.y) / viewport.scale };
}

/** Zooms while the map point under `anchor` stays where it is on screen. */
export function zoomViewport(viewport: Viewport, factor: number, anchor: Point): Viewport {
  const scale = clampScale(viewport.scale * factor);
  const point = toMapPoint(viewport, anchor);
  return { scale, x: anchor.x - point.x * scale, y: anchor.y - point.y * scale };
}

/** A viewport between two others, for moving the map smoothly. */
export function mixViewport(from: Viewport, to: Viewport, progress: number): Viewport {
  const mix = (a: number, b: number) => a + (b - a) * progress;
  return { scale: mix(from.scale, to.scale), x: mix(from.x, to.x), y: mix(from.y, to.y) };
}

/** Moves the map as little as it takes to show the middle of an item, and not at all when it already shows. */
export function revealItem(viewport: Viewport, item: PlacedItem, size: Size): Viewport {
  const isZone = item.type === "Zone";
  const x = viewport.x + (item.x + (isZone ? item.width / 2 : 0)) * viewport.scale;
  const y = viewport.y + (item.y + (isZone ? item.height / 2 : 0)) * viewport.scale;
  const clamp = (value: number, length: number) =>
    Math.min(Math.max(value, FIT_PADDING), Math.max(FIT_PADDING, length - FIT_PADDING));
  return {
    ...viewport,
    x: viewport.x + clamp(x, size.width) - x,
    y: viewport.y + clamp(y, size.height) - y,
  };
}
