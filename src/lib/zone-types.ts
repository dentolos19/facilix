import type { JsonValue } from "#/lib/json";

export const ZONE_TYPES = [
  { value: "generic", label: "Generic" },
  { value: "office", label: "Office" },
  { value: "car-park", label: "Car Park" },
  { value: "factory-floor", label: "Factory Floor" },
  { value: "warehouse", label: "Warehouse" },
  { value: "loading-bay", label: "Loading Bay" },
  { value: "storage", label: "Storage" },
  { value: "lobby", label: "Lobby" },
  { value: "meeting-room", label: "Meeting Room" },
  { value: "break-room", label: "Break Room" },
  { value: "server-room", label: "Server Room" },
  { value: "laboratory", label: "Laboratory" },
] as const;

export type ZoneType = (typeof ZONE_TYPES)[number]["value"];

/** The zone type with this value, or the generic one. */
export function getZoneType(value: JsonValue | undefined): (typeof ZONE_TYPES)[number] {
  return ZONE_TYPES.find((type) => type.value === value) ?? ZONE_TYPES[0];
}
