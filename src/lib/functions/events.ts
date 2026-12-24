import { createServerFn } from "@tanstack/react-start";
import { env } from "cloudflare:workers";
import { and, asc, desc, eq, getTableColumns, inArray, lt } from "drizzle-orm";

import { assetUrl } from "#/lib/assets";
import { createDatabase, idList, schema } from "#/lib/database";
import type { Asset, EventAttachment, FacilityEvent } from "#/lib/database/schema";
import { requireFacilityAccess } from "#/lib/functions/access";
import { handleErrors } from "#/lib/functions/middleware";
import { cursorDate, rowLimit } from "#/lib/functions/query";
import { normalizeFacilitySettings, shouldShowInGlobalEvents } from "#/lib/monitoring/event-types";

export type EventAttachmentRow = EventAttachment & Pick<Asset, "name" | "size" | "type"> & { url: string };

export type FacilityEventRow = FacilityEvent & { attachments: EventAttachmentRow[] };

type Database = ReturnType<typeof createDatabase>;

interface EventQuery {
  facilityId: string;
  deviceId?: string;
  /** The time a page ends before, as an ISO date. */
  before?: string;
}

/** The latest matching events, newest first. */
function findEvents(db: Database, { before, deviceId, facilityId }: EventQuery, limit: number) {
  const event = schema.facilityEvent;
  return db
    .select()
    .from(event)
    .where(
      and(
        eq(event.facilityId, facilityId),
        deviceId ? eq(event.deviceId, deviceId) : undefined,
        before ? lt(event.createdAt, cursorDate(before)) : undefined,
      ),
    )
    .orderBy(desc(event.createdAt))
    .limit(limit);
}

/** The latest events that the facility's settings show. */
async function findShownEvents(db: Database, query: EventQuery, limit: number): Promise<FacilityEvent[]> {
  const [[facility], events] = await Promise.all([
    db
      .select({ settings: schema.facility.settings })
      .from(schema.facility)
      .where(eq(schema.facility.id, query.facilityId))
      .limit(1),
    // The settings hide some of them, so more are read than asked for.
    findEvents(db, query, limit * 3),
  ]);
  const settings = normalizeFacilitySettings(facility?.settings);
  return events.filter((event) => shouldShowInGlobalEvents(event.type, event.severity, settings));
}

async function withAttachments(db: Database, events: FacilityEvent[]): Promise<FacilityEventRow[]> {
  if (events.length === 0) return [];

  const rows = await db
    .select({
      ...getTableColumns(schema.eventAttachment),
      name: schema.asset.name,
      type: schema.asset.type,
      size: schema.asset.size,
    })
    .from(schema.eventAttachment)
    .innerJoin(schema.asset, eq(schema.eventAttachment.assetId, schema.asset.id))
    .where(inArray(schema.eventAttachment.eventId, idList(events.map((event) => event.id))))
    .orderBy(asc(schema.eventAttachment.sortOrder), asc(schema.eventAttachment.createdAt));

  const byEvent = new Map<string, EventAttachmentRow[]>(events.map((event) => [event.id, []]));
  for (const row of rows) byEvent.get(row.eventId)?.push({ ...row, url: assetUrl(row.assetId) });
  return events.map((event) => ({ ...event, attachments: byEvent.get(event.id) ?? [] }));
}

/**
 * Get a facility's events that its settings show, newest first (200 by default, 500 at most). With
 * `includeGroupingContext`, up to three times as many follow, so that older repeats can join their incident.
 */
export const getFacilityEvents = createServerFn({ method: "GET" })
  .middleware([handleErrors])
  .validator((data: { facilityId: string; limit?: number; before?: string; includeGroupingContext?: boolean }) => {
    if (!data.facilityId) throw new Error("Facility ID is required");
    return data;
  })
  .handler(async ({ data }) => {
    const db = createDatabase(env.DATABASE);
    await requireFacilityAccess(data.facilityId);
    const limit = rowLimit(data.limit, 200, 500);

    const [events, devices] = await Promise.all([
      findShownEvents(db, { before: data.before, facilityId: data.facilityId }, limit),
      db
        .select({ id: schema.facilityDevice.id, name: schema.facilityDevice.name })
        .from(schema.facilityDevice)
        .where(eq(schema.facilityDevice.facilityId, data.facilityId)),
    ]);
    const deviceNames = new Map(devices.map((device) => [device.id, device.name]));
    const rows = await withAttachments(db, data.includeGroupingContext ? events : events.slice(0, limit));
    return rows.map((event) => ({
      ...event,
      deviceName: event.deviceId ? (deviceNames.get(event.deviceId) ?? "Unknown Device") : "System",
    }));
  });

/** Get a device's events that the facility's settings show, newest first (200 by default, 500 at most). */
export const getDeviceEvents = createServerFn({ method: "GET" })
  .middleware([handleErrors])
  .validator((data: { facilityId: string; deviceId: string; limit?: number; before?: string }) => {
    if (!data.facilityId) throw new Error("Facility ID is required");
    if (!data.deviceId) throw new Error("Device ID is required");
    return data;
  })
  .handler(async ({ data }) => {
    const db = createDatabase(env.DATABASE);
    await requireFacilityAccess(data.facilityId);
    const limit = rowLimit(data.limit, 200, 500);
    const events = await findShownEvents(db, data, limit);
    return withAttachments(db, events.slice(0, limit));
  });

/** Get every event of a facility, whatever its settings show, newest first (500 by default, 1,000 at most). */
export const getAllFacilityEvents = createServerFn({ method: "GET" })
  .middleware([handleErrors])
  .validator((data: { facilityId: string; limit?: number; before?: string }) => {
    if (!data.facilityId) throw new Error("Facility ID is required");
    return data;
  })
  .handler(async ({ data }) => {
    const db = createDatabase(env.DATABASE);
    await requireFacilityAccess(data.facilityId);
    const query = { before: data.before, facilityId: data.facilityId };
    return withAttachments(db, await findEvents(db, query, rowLimit(data.limit, 500, 1000)));
  });
