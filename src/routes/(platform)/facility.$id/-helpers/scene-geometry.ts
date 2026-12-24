import type { PlacedItem } from "#/lib/placed-items";
import { getZoneType, type ZoneType } from "#/lib/zone-types";

const CANVAS_SCALE = 0.05;

const ROOM_HEIGHT = 3.2;
export const WALL_THICKNESS = 0.15;
export const FLOOR_THICKNESS = 0.1;

const DOOR_WIDTH = 1.0;
const DOOR_HEIGHT = 2.4;

const WINDOW_WIDTH = 1.2;
const WINDOW_HEIGHT = 1.5;
const WINDOW_SILL = 1.0;

const DEVICE_HEIGHTS = { CCTV: 2.8, Sensor: 1.6, Signal: 2.2 };
export const DEVICE_MARKER_RADIUS = 0.2;
export const DEVICE_MARKER_HEIGHT = 0.3;
export const DEVICE_POLE_RADIUS = 0.06;

const DECOR_DEVICE_CLEARANCE = 0.5;
const DECOR_DOOR_CLEARANCE = 0.6;
const DECOR_MIN_ROOM = 1.2;

interface Vec2 {
  x: number;
  z: number;
}

export interface Rect {
  x: number;
  z: number;
  width: number;
  depth: number;
}

export interface RoomDescriptor {
  id: string;
  zoneType: ZoneType;
  rect: Rect;
  walls: WallSegment[];
}

export interface WallSegment {
  type: "wall" | "door" | "window";
  start: Vec2;
  end: Vec2;
  height: number;
  bottomY: number;
}

export interface DevicePlacement {
  id: string;
  type: keyof typeof DEVICE_HEIGHTS;
  position: Vec2 & { y: number };
  iconColor: string;
  status: string;
}

export type DecorationKind =
  | "barrel"
  | "cabinet"
  | "chair"
  | "conferenceTable"
  | "counter"
  | "crate"
  | "desk"
  | "labBench"
  | "machine"
  | "pallet"
  | "plant"
  | "rack"
  | "receptionDesk"
  | "safetyCone"
  | "serverRack"
  | "sofa"
  | "stool"
  | "table"
  | "vehicle"
  | "wasteBin";

export interface DecorationItem {
  kind: DecorationKind;
  position: Vec2;
  rotation: number;
  scale: number;
}

interface SceneDescriptor {
  rooms: RoomDescriptor[];
  devices: DevicePlacement[];
  decorations: DecorationItem[];
  bounds: Rect;
}

function canvasToWorld(canvasX: number, canvasY: number): Vec2 {
  return { x: canvasX * CANVAS_SCALE, z: -canvasY * CANVAS_SCALE };
}

function zoneRect(zone: PlacedItem): Rect {
  const topLeft = canvasToWorld(zone.x, zone.y);
  const bottomRight = canvasToWorld(zone.x + zone.width, zone.y + zone.height);
  return {
    x: topLeft.x,
    z: bottomRight.z,
    width: bottomRight.x - topLeft.x,
    depth: topLeft.z - bottomRight.z,
  };
}

// ─── Walls ──────────────────────────────────────────────────────────────

type Edge = "top" | "bottom" | "left" | "right";

const EDGES: Edge[] = ["top", "bottom", "left", "right"];
const OPPOSITE_EDGE: Record<Edge, Edge> = { bottom: "top", left: "right", right: "left", top: "bottom" };
/** Where a room gets its way out, on the first of these edges that no other room touches. */
const EXTERIOR_DOOR_ORDER: Edge[] = ["bottom", "top", "right", "left"];

/** A door or window in a wall, measured along that wall. */
interface Opening {
  type: "door" | "window";
  start: number;
  end: number;
}

function isHorizontal(edge: Edge): boolean {
  return edge === "top" || edge === "bottom";
}

/** The line an edge lies on, and where it starts and ends along that line. */
function edgeLine(rect: Rect, edge: Edge): { at: number; start: number; end: number } {
  if (isHorizontal(edge)) {
    return { at: edge === "top" ? rect.z : rect.z + rect.depth, end: rect.x + rect.width, start: rect.x };
  }
  return { at: edge === "left" ? rect.x : rect.x + rect.width, end: rect.z + rect.depth, start: rect.z };
}

/** The stretches of an edge that touch another room. */
function sharedStretches(room: RoomDescriptor, rooms: RoomDescriptor[], edge: Edge): { start: number; end: number }[] {
  const line = edgeLine(room.rect, edge);
  return rooms.flatMap((other) => {
    if (other === room) return [];
    const otherLine = edgeLine(other.rect, OPPOSITE_EDGE[edge]);
    if (Math.abs(line.at - otherLine.at) >= 0.01) return [];
    const start = Math.max(line.start, otherLine.start);
    const end = Math.min(line.end, otherLine.end);
    return end - start > 0.05 ? [{ end, start }] : [];
  });
}

function centeredOpening(type: Opening["type"], center: number): Opening {
  const halfWidth = (type === "door" ? DOOR_WIDTH : WINDOW_WIDTH) / 2;
  return { end: center + halfWidth, start: center - halfWidth, type };
}

function windowsOf({ end, start }: { start: number; end: number }): Opening[] {
  const length = end - start;
  if (length > WINDOW_WIDTH * 3) {
    return [1, 2, 3].map((quarter) => centeredOpening("window", start + (length / 4) * quarter));
  }
  return length > WINDOW_WIDTH * 1.5 ? [centeredOpening("window", start + length / 2)] : [];
}

/** Joins openings that overlap, which keep the type of the first one. */
function mergeOpenings(openings: Opening[]): Opening[] {
  const merged: Opening[] = [];
  for (const opening of [...openings].sort((a, b) => a.start - b.start)) {
    const previous = merged.at(-1);
    if (previous && opening.start <= previous.end + 0.01) previous.end = Math.max(previous.end, opening.end);
    else merged.push({ ...opening });
  }
  return merged;
}

function buildWall(rect: Rect, edge: Edge, openings: Opening[]): WallSegment[] {
  const line = edgeLine(rect, edge);
  if (line.end - line.start <= 0.01) return [];

  const segments: WallSegment[] = [];
  const point = (along: number): Vec2 => (isHorizontal(edge) ? { x: along, z: line.at } : { x: line.at, z: along });
  const add = (type: WallSegment["type"], start: number, end: number, bottomY: number, topY: number) =>
    segments.push({ bottomY, end: point(end), height: topY - bottomY, start: point(start), type });

  let cursor = line.start;
  for (const opening of mergeOpenings(openings)) {
    const start = Math.max(opening.start, cursor);
    const end = Math.min(opening.end, line.end);
    if (start > cursor + 0.01) add("wall", cursor, start, 0, ROOM_HEIGHT);
    if (end > start + 0.01) {
      const bottomY = opening.type === "door" ? 0 : WINDOW_SILL;
      const topY = opening.type === "door" ? DOOR_HEIGHT : WINDOW_SILL + WINDOW_HEIGHT;
      if (bottomY > 0) add("wall", start, end, 0, bottomY);
      add(opening.type, start, end, bottomY, topY);
      add("wall", start, end, topY, ROOM_HEIGHT);
    }
    cursor = Math.max(cursor, end);
  }
  if (cursor < line.end - 0.01) add("wall", cursor, line.end, 0, ROOM_HEIGHT);

  return segments;
}

/** Walls with a door to each room next to this one, windows on the other edges, and a way out. */
function buildWalls(room: RoomDescriptor, rooms: RoomDescriptor[]): WallSegment[] {
  if (room.zoneType === "car-park") return [];

  const shared = new Map(EDGES.map((edge) => [edge, sharedStretches(room, rooms, edge)]));
  const exteriorEdge = EXTERIOR_DOOR_ORDER.find((edge) => shared.get(edge)?.length === 0);

  return EDGES.flatMap((edge) => {
    const line = edgeLine(room.rect, edge);
    const stretches = shared.get(edge) ?? [];
    if (stretches.length > 0) {
      const doors = stretches
        .filter(({ end, start }) => end - start >= WALL_THICKNESS)
        .map(({ end, start }) => centeredOpening("door", start + (end - start) / 2));
      return buildWall(room.rect, edge, doors);
    }

    const windows = windowsOf(line);
    if (edge !== exteriorEdge || line.end - line.start < DOOR_WIDTH + 0.5) return buildWall(room.rect, edge, windows);

    // The door takes the place of any window it would overlap, or merging the two would leave only the window
    const door = centeredOpening("door", line.start + (line.end - line.start) / 2);
    const besideDoor = windows.filter(({ end, start }) => end < door.start - 0.01 || start > door.end + 0.01);
    return buildWall(room.rect, edge, [door, ...besideDoor]);
  });
}

function resolveZoneType(zone: PlacedItem): ZoneType {
  const configuredType = getZoneType(zone.props.zoneType).value;
  if (configuredType !== "generic") return configuredType;

  // Existing layouts predate the persisted Zone Type field, so retain their intended scene treatment.
  const name = zone.name.toLowerCase();
  if (name.includes("car park") || name.includes("parking")) return "car-park";
  if (name.includes("factory")) return "factory-floor";
  if (name.includes("warehouse")) return "warehouse";
  if (name.includes("loading")) return "loading-bay";
  if (name.includes("storage")) return "storage";
  if (name.includes("lobby") || name.includes("reception")) return "lobby";
  if (name.includes("meeting") || name.includes("conference")) return "meeting-room";
  if (name.includes("break") || name.includes("kitchen")) return "break-room";
  if (name.includes("server") || name.includes("data center")) return "server-room";
  if (name.includes("laboratory") || name.includes("lab")) return "laboratory";
  if (name.includes("office")) return "office";
  return "generic";
}

// ─── Furniture ──────────────────────────────────────────────────────────

interface GridOptions {
  gap: number;
  inset: number;
  maxColumns: number;
  maxRows: number;
}

/** As many evenly spaced positions as fit in the room for items of this size. */
function gridPositions(
  rect: Rect,
  itemWidth: number,
  itemDepth: number,
  { gap, inset, maxColumns, maxRows }: GridOptions,
): Vec2[] {
  const usableWidth = rect.width - inset * 2;
  const usableDepth = rect.depth - inset * 2;
  if (usableWidth <= 0 || usableDepth <= 0) return [];

  const columns = Math.max(1, Math.min(maxColumns, Math.floor((usableWidth + gap) / (itemWidth + gap))));
  const rows = Math.max(1, Math.min(maxRows, Math.floor((usableDepth + gap) / (itemDepth + gap))));

  return Array.from({ length: rows * columns }, (_, index) => ({
    x: rect.x + inset + (usableWidth * ((index % columns) + 0.5)) / columns,
    z: rect.z + inset + (usableDepth * (Math.floor(index / columns) + 0.5)) / rows,
  }));
}

function cornerPositions(rect: Rect): Vec2[] {
  const inset = 0.5;
  return [
    { x: rect.x + inset, z: rect.z + inset },
    { x: rect.x + rect.width - inset, z: rect.z + rect.depth - inset },
    { x: rect.x + rect.width - inset, z: rect.z + inset },
    { x: rect.x + inset, z: rect.z + rect.depth - inset },
  ];
}

function edgePositions(
  rect: Rect,
  edge: Edge,
  spacing: number,
  { max, wallOffset }: { max: number; wallOffset: number },
): Vec2[] {
  const inset = 0.75;
  const horizontal = isHorizontal(edge);
  const edgeLength = horizontal ? rect.width : rect.depth;
  const usableLength = edgeLength - inset * 2;
  if (usableLength <= 0) return [];

  const count = Math.max(1, Math.min(max, Math.floor((usableLength + spacing * 0.3) / spacing)));
  return Array.from({ length: count }, (_, index) => {
    const offset = inset + (usableLength * (index + 0.5)) / count;
    if (horizontal) {
      return {
        x: rect.x + offset,
        z: edge === "top" ? rect.z + wallOffset : rect.z + rect.depth - wallOffset,
      };
    }
    return {
      x: edge === "left" ? rect.x + wallOffset : rect.x + rect.width - wallOffset,
      z: rect.z + offset,
    };
  });
}

function offsetPosition(position: Vec2, localX: number, localZ: number, rotation: number): Vec2 {
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  return {
    x: position.x + localX * cos - localZ * sin,
    z: position.z + localX * sin + localZ * cos,
  };
}

function distance(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function buildZoneDecorations(room: RoomDescriptor, devices: DevicePlacement[]): DecorationItem[] {
  if (room.rect.width < DECOR_MIN_ROOM || room.rect.depth < DECOR_MIN_ROOM) return [];

  const decorations: DecorationItem[] = [];
  const center = {
    x: room.rect.x + room.rect.width / 2,
    z: room.rect.z + room.rect.depth / 2,
  };
  const doors = room.walls
    .filter((wall) => wall.type === "door")
    .map(({ end, start }) => ({ x: (start.x + end.x) / 2, z: (start.z + end.z) / 2 }));
  const wide = room.rect.width >= room.rect.depth;
  const deskRotation = wide ? 0 : Math.PI / 2;

  /** Places an item, unless it would cover a device or block a door. */
  const add = (kind: DecorationKind, position: Vec2, rotation = 0, scale = 1) => {
    if (devices.some((device) => distance(position, device.position) < DECOR_DEVICE_CLEARANCE)) return;
    if (doors.some((door) => distance(position, door) < DECOR_DOOR_CLEARANCE)) return;
    decorations.push({ kind, position, rotation, scale });
  };
  const addGrid = (
    kind: DecorationKind,
    itemWidth: number,
    itemDepth: number,
    { rotation, scale, ...options }: GridOptions & { rotation?: number; scale?: number },
  ) => {
    for (const position of gridPositions(room.rect, itemWidth, itemDepth, options))
      add(kind, position, rotation, scale);
  };
  const addCorners = (kinds: DecorationKind[], scale: number) => {
    const count = Math.max(1, Math.floor((room.rect.width * room.rect.depth) / 14));
    for (const [index, position] of cornerPositions(room.rect).slice(0, count).entries()) {
      add(kinds[index], position, 0, scale);
    }
  };

  switch (room.zoneType) {
    case "car-park": {
      addGrid("vehicle", wide ? 2.35 : 2.65, wide ? 2.65 : 2.35, {
        gap: 0.35,
        inset: 1.1,
        maxColumns: 6,
        maxRows: 4,
        rotation: deskRotation,
      });
      addCorners(["safetyCone", "safetyCone", "safetyCone", "safetyCone"], 0.8);
      break;
    }
    case "office": {
      const desks = gridPositions(room.rect, 1.55, 1.55, {
        gap: 0.25,
        inset: 0.9,
        maxColumns: 6,
        maxRows: 5,
      });
      for (const position of desks) {
        add("desk", position, deskRotation);
        add("chair", offsetPosition(position, 0, 0.68, deskRotation), deskRotation);
      }
      addCorners(["cabinet", "plant", "plant", "wasteBin"], 0.85);
      break;
    }
    case "meeting-room": {
      const tableScale = Math.max(0.8, Math.min(1.5, Math.min(room.rect.width / 5.5, room.rect.depth / 4.2)));
      add("conferenceTable", center, deskRotation, tableScale);

      const sideChairCount = Math.max(2, Math.min(4, Math.floor(tableScale * 2.6)));
      for (let index = 0; index < sideChairCount; index++) {
        const along = -0.82 * tableScale + (1.64 * tableScale * index) / (sideChairCount - 1);
        add("chair", offsetPosition(center, along, -0.82 * tableScale, deskRotation), deskRotation, 0.9);
        add("chair", offsetPosition(center, along, 0.82 * tableScale, deskRotation), deskRotation + Math.PI, 0.9);
      }
      add("chair", offsetPosition(center, -1.38 * tableScale, 0, deskRotation), deskRotation + Math.PI / 2, 0.9);
      add("chair", offsetPosition(center, 1.38 * tableScale, 0, deskRotation), deskRotation - Math.PI / 2, 0.9);
      addCorners(["plant", "plant", "cabinet", "wasteBin"], 0.82);
      break;
    }
    case "break-room": {
      const tables = gridPositions(room.rect, 2.5, 2.45, { gap: 0.45, inset: 1.25, maxColumns: 3, maxRows: 3 });
      for (const position of tables) {
        add("table", position, deskRotation, 0.9);
        add("chair", offsetPosition(position, 0, -0.72, deskRotation), deskRotation, 0.82);
        add("chair", offsetPosition(position, 0, 0.72, deskRotation), deskRotation + Math.PI, 0.82);
      }
      for (const position of edgePositions(room.rect, wide ? "top" : "left", 2.1, { max: 3, wallOffset: 0.38 })) {
        add("counter", position, deskRotation, 0.85);
      }
      addCorners(["plant", "wasteBin", "plant", "cabinet"], 0.78);
      break;
    }
    case "lobby": {
      const receptionPosition = wide ? { x: center.x, z: room.rect.z + 0.85 } : { x: room.rect.x + 0.85, z: center.z };
      add("receptionDesk", receptionPosition, deskRotation, 0.95);
      const sofaEdge = wide ? "bottom" : "right";
      for (const position of edgePositions(room.rect, sofaEdge, 2.05, { max: 4, wallOffset: 0.65 })) {
        add("sofa", position, deskRotation, 0.9);
      }
      add("table", center, deskRotation, 0.55);
      addCorners(["plant", "plant", "plant", "plant"], 0.9);
      break;
    }
    case "warehouse": {
      addGrid("rack", wide ? 1.85 : 1.55, wide ? 1.55 : 1.85, {
        gap: 0.3,
        inset: 1.05,
        maxColumns: 7,
        maxRows: 5,
        rotation: deskRotation,
      });
      addCorners(["pallet", "crate", "pallet", "crate"], 0.82);
      break;
    }
    case "loading-bay": {
      addGrid("pallet", 1.65, 1.45, {
        gap: 0.3,
        inset: 1,
        maxColumns: 6,
        maxRows: 5,
      });
      for (const position of edgePositions(room.rect, wide ? "bottom" : "right", 1.4, { max: 6, wallOffset: 0.45 })) {
        add("crate", position, 0, 0.78);
      }
      addCorners(["barrel", "safetyCone", "barrel", "safetyCone"], 0.82);
      break;
    }
    case "storage": {
      addGrid("rack", wide ? 1.55 : 1.4, wide ? 1.4 : 1.55, {
        gap: 0.25,
        inset: 0.85,
        maxColumns: 5,
        maxRows: 4,
        rotation: deskRotation,
        scale: 0.9,
      });
      addCorners(["crate", "crate", "pallet", "wasteBin"], 0.75);
      break;
    }
    case "factory-floor": {
      addGrid("machine", 2.2, 2.05, {
        gap: 0.35,
        inset: 1.15,
        maxColumns: 6,
        maxRows: 5,
        rotation: deskRotation,
      });
      for (const position of edgePositions(room.rect, wide ? "bottom" : "right", 1.65, { max: 6, wallOffset: 0.55 })) {
        add("pallet", position, deskRotation, 0.8);
      }
      addCorners(["safetyCone", "barrel", "safetyCone", "wasteBin"], 0.8);
      break;
    }
    case "server-room": {
      addGrid("serverRack", wide ? 1.45 : 1.3, wide ? 1.3 : 1.45, {
        gap: 0.25,
        inset: 0.72,
        maxColumns: 6,
        maxRows: 5,
        rotation: deskRotation,
      });
      addCorners(["cabinet", "wasteBin", "cabinet", "wasteBin"], 0.7);
      break;
    }
    case "laboratory": {
      const benches = gridPositions(room.rect, wide ? 1.8 : 1.65, wide ? 1.65 : 1.8, {
        gap: 0.3,
        inset: 0.9,
        maxColumns: 5,
        maxRows: 4,
      });
      for (const position of benches) {
        add("labBench", position, deskRotation);
        add("stool", offsetPosition(position, 0, 0.72, deskRotation), deskRotation, 0.85);
      }
      addCorners(["cabinet", "plant", "cabinet", "wasteBin"], 0.78);
      break;
    }
    case "generic": {
      const desks = gridPositions(room.rect, 1.55, 1.35, {
        gap: 0.25,
        inset: 0.75,
        maxColumns: 4,
        maxRows: 4,
      });
      for (const position of desks) {
        add("desk", position, deskRotation, 0.9);
        add("chair", offsetPosition(position, 0, 0.68, deskRotation), deskRotation, 0.82);
      }
      addCorners(["plant", "cabinet", "plant", "wasteBin"], 0.78);
      break;
    }
  }

  return decorations;
}

// ─── Scene ──────────────────────────────────────────────────────────────

export function buildSceneDescriptor(placedItems: PlacedItem[]): SceneDescriptor {
  const rooms = placedItems
    .filter((item) => item.type === "Zone")
    .map((zone): RoomDescriptor => ({ id: zone.id, rect: zoneRect(zone), walls: [], zoneType: resolveZoneType(zone) }));
  for (const room of rooms) room.walls = buildWalls(room, rooms);

  const devices = placedItems.flatMap((item): DevicePlacement[] => {
    if (item.type === "Zone") return [];
    return [
      {
        iconColor: String(item.props.iconColor || "#10b981"),
        id: item.id,
        position: { ...canvasToWorld(item.x, item.y), y: DEVICE_HEIGHTS[item.type] },
        status: item.status,
        type: item.type,
      },
    ];
  });

  return {
    bounds: sceneBounds(rooms, devices),
    decorations: rooms.flatMap((room) => buildZoneDecorations(room, devices)),
    devices,
    rooms,
  };
}

function sceneBounds(rooms: RoomDescriptor[], devices: DevicePlacement[]): Rect {
  const padding = 2;
  const areas = [
    ...rooms.map(({ rect }) => ({ margin: WALL_THICKNESS, ...rect })),
    ...devices.map(({ position }) => ({ depth: 0, margin: 1, width: 0, x: position.x, z: position.z })),
  ];
  if (areas.length === 0) areas.push({ depth: 0, margin: 5, width: 0, x: 0, z: 0 });

  const minX = Math.min(...areas.map((area) => area.x - area.margin));
  const minZ = Math.min(...areas.map((area) => area.z - area.margin));
  const maxX = Math.max(...areas.map((area) => area.x + area.width + area.margin));
  const maxZ = Math.max(...areas.map((area) => area.z + area.depth + area.margin));
  return {
    x: minX - padding,
    z: minZ - padding,
    width: maxX - minX + padding * 2,
    depth: maxZ - minZ + padding * 2,
  };
}
