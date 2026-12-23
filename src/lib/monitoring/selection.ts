import type { FacilityEventView } from "#/lib/functions/events";

export type MonitoringSelection =
  { kind: "event"; eventId: string } | { kind: "device"; deviceId: string } | { kind: "zone"; zoneId: string } | null;

export function isEventSelected(selection: MonitoringSelection, eventId: string): boolean {
  return selection?.kind === "event" && selection.eventId === eventId;
}

export function isDeviceSelected(selection: MonitoringSelection, deviceId: string | null): boolean {
  return Boolean(deviceId && selection?.kind === "device" && selection.deviceId === deviceId);
}

/** The device or zone that is selected on the map. */
export function selectedItemId(selection: MonitoringSelection): string | null {
  if (selection?.kind === "device") return selection.deviceId;
  if (selection?.kind === "zone") return selection.zoneId;
  return null;
}

export function selectItem(item: { id: string; type: string } | null | undefined): MonitoringSelection {
  if (!item) return null;
  return item.type === "Zone" ? { kind: "zone", zoneId: item.id } : { kind: "device", deviceId: item.id };
}

/** Drops the selection when the device or zone it points at was removed. */
export function deselectRemoved(selection: MonitoringSelection, removedIds: ReadonlySet<string>): MonitoringSelection {
  const id = selectedItemId(selection);
  return id && removedIds.has(id) ? null : selection;
}

/** Finds a grouped event by the ID of any event in the group, because a repeat gives the group a new ID. */
export function findEvent(events: FacilityEventView[], eventId: string): FacilityEventView | undefined {
  return (
    events.find((event) => event.id === eventId) ??
    events.find((event) => event.occurrences.some((occurrence) => occurrence.id === eventId))
  );
}
