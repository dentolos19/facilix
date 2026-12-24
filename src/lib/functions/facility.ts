import { createServerFn } from "@tanstack/react-start";
import { env } from "cloudflare:workers";
import { and, eq, inArray, ne, notInArray, sql } from "drizzle-orm";

import { createDatabase, idList, schema } from "#/lib/database";
import { getAccessContext, requireAccessContext, requireFacilityAccess } from "#/lib/functions/access";
import { handleErrors } from "#/lib/functions/middleware";
import { HttpError } from "#/lib/http.server";
import type { JsonObject } from "#/lib/json";
import { MAX_FACILITY_NAME_LENGTH, parseImportedFacilityLayout } from "#/lib/layouts";
import { type DeviceStatus, loadDeviceStatuses } from "#/lib/monitoring/device-status";
import { loadMonitoringStatus } from "#/lib/monitoring/monitoring-status.server";
import {
  type CanvasLayoutData,
  type DeviceRow,
  type PlacedItem,
  type PlacedItemType,
  toCanvasData,
  toDevicePayloads,
  toZonePayloads,
  type ZoneRow,
} from "#/lib/placed-items";
import { deleteUnusedAssets } from "#/lib/retention";

// ─── Helpers ──────────────────────────────────────────────────────────────

// D1 binds at most 100 parameters per statement, and an upserted item row takes up to 10 plus two shared ones.
const ROWS_PER_INSERT = 9;

function inChunks<Row, Statement>(rows: Row[], statement: (chunk: Row[]) => Statement): Statement[] {
  return Array.from({ length: Math.ceil(rows.length / ROWS_PER_INSERT) }, (_, index) =>
    statement(rows.slice(index * ROWS_PER_INSERT, (index + 1) * ROWS_PER_INSERT)),
  );
}

/** Writes a new facility with its owner, zones, and devices in one transaction, so a failure leaves nothing behind. */
async function insertFacility(
  userId: string,
  facility: typeof schema.facility.$inferInsert & { id: string },
  zones: Array<typeof schema.facilityZone.$inferInsert>,
  devices: Array<typeof schema.facilityDevice.$inferInsert>,
) {
  const db = createDatabase(env.DATABASE);
  await db.batch([
    db.insert(schema.facility).values(facility),
    db.insert(schema.facilityMember).values({ facilityId: facility.id, userId }),
    ...inChunks(zones, (chunk) => db.insert(schema.facilityZone).values(chunk)),
    ...inChunks(devices, (chunk) => db.insert(schema.facilityDevice).values(chunk)),
  ]);
  return { id: facility.id, name: facility.name };
}

// ─── Exported types ───────────────────────────────────────────────────────

export type FacilityRow = Pick<typeof schema.facility.$inferSelect, "data" | "id" | "name"> & { isMember: boolean };

interface SaveInput {
  facilityId: string;
  name: string;
  canvasData: CanvasLayoutData;
  zones: ZoneRow[];
  devices: DeviceRow[];
}

// ─── CRUD server functions ────────────────────────────────────────────────

export const getFacilities = createServerFn({ method: "GET" })
  .middleware([handleErrors])
  .validator((data?: { includeAll?: boolean }) => data)
  .handler(async ({ data }): Promise<FacilityRow[]> => {
    const db = createDatabase(env.DATABASE);
    const ctx = await getAccessContext();

    if (!ctx) return [];

    const columns = { data: schema.facility.data, id: schema.facility.id, name: schema.facility.name };
    if (ctx.isAdmin && data?.includeAll) {
      const [facilities, memberships] = await Promise.all([
        db.select(columns).from(schema.facility),
        db
          .select({ facilityId: schema.facilityMember.facilityId })
          .from(schema.facilityMember)
          .where(eq(schema.facilityMember.userId, ctx.userId)),
      ]);
      const memberFacilityIds = new Set(memberships.map((membership) => membership.facilityId));
      return facilities.map((facility) => ({ ...facility, isMember: memberFacilityIds.has(facility.id) }));
    }

    const facilities = await db
      .select(columns)
      .from(schema.facility)
      .innerJoin(schema.facilityMember, eq(schema.facility.id, schema.facilityMember.facilityId))
      .where(eq(schema.facilityMember.userId, ctx.userId));
    return facilities.map((facility) => ({ ...facility, isMember: true }));
  });

export const createFacility = createServerFn({ method: "POST" })
  .middleware([handleErrors])
  .validator((data: { name: string; initialItems?: PlacedItem[] }) => {
    if (typeof data.name !== "string" || !data.name.trim()) {
      throw new Error("Name is required");
    }
    if (data.name.trim().length > MAX_FACILITY_NAME_LENGTH) {
      throw new HttpError(400, `The name can have up to ${MAX_FACILITY_NAME_LENGTH} characters.`);
    }
    if (data.initialItems !== undefined && !Array.isArray(data.initialItems)) {
      throw new Error("Initial layout items must be an array");
    }
    return { ...data, name: data.name.trim() };
  })
  .handler(async ({ data }) => {
    const { userId } = await requireAccessContext();
    const initialItems = parseImportedFacilityLayout({ items: data.initialItems ?? [] }, []);
    const id = crypto.randomUUID();
    return insertFacility(
      userId,
      { id, name: data.name, data: toCanvasData(initialItems) },
      toZonePayloads(id, initialItems),
      toDevicePayloads(id, initialItems),
    );
  });

function copyName(name: string): string {
  const suffix = " (Copy)";
  return `${name.slice(0, MAX_FACILITY_NAME_LENGTH - suffix.length).trimEnd()}${suffix}`;
}

export const duplicateFacility = createServerFn({ method: "POST" })
  .middleware([handleErrors])
  .validator((data: { id: string }) => {
    if (!data.id) throw new Error("Facility ID is required");
    return data;
  })
  .handler(async ({ data }) => {
    const db = createDatabase(env.DATABASE);
    const { userId } = await requireFacilityAccess(data.id);

    const [source] = await db.select().from(schema.facility).where(eq(schema.facility.id, data.id)).limit(1);

    if (!source) throw new HttpError(404, "Facility not found.");

    const [sourceZones, sourceDevices] = await Promise.all([
      db.select().from(schema.facilityZone).where(eq(schema.facilityZone.facilityId, data.id)),
      db.select().from(schema.facilityDevice).where(eq(schema.facilityDevice.facilityId, data.id)),
    ]);

    const idMap = new Map([...sourceZones, ...sourceDevices].map((item) => [item.id, crypto.randomUUID()]));

    const remappedData: CanvasLayoutData = {
      version: 1,
      items: source.data.items.map((item) => ({
        ...item,
        id: idMap.get(item.id) ?? crypto.randomUUID(),
      })),
    };

    const id = crypto.randomUUID();
    return insertFacility(
      userId,
      { id, name: copyName(source.name), data: remappedData, settings: source.settings },
      sourceZones.map((zone) => ({
        id: idMap.get(zone.id),
        facilityId: id,
        name: zone.name,
        data: zone.data,
        notes: zone.notes,
      })),
      sourceDevices.map((device) => ({
        id: idMap.get(device.id),
        facilityId: id,
        zoneId: device.zoneId ? (idMap.get(device.zoneId) ?? null) : null,
        name: device.name,
        type: device.type,
        status: device.status,
        data: device.data,
        notes: device.notes,
      })),
    );
  });

/**
 * Load the full editor state for a facility.
 */
export const loadFacility = createServerFn({ method: "GET" })
  .middleware([handleErrors])
  .validator((data: { id: string }) => {
    if (!data.id) throw new Error("Facility ID is required");
    return data;
  })
  .handler(async ({ data }) => {
    const db = createDatabase(env.DATABASE);
    await requireFacilityAccess(data.id);

    const [fac] = await db.select().from(schema.facility).where(eq(schema.facility.id, data.id)).limit(1);

    if (!fac) throw new HttpError(404, "Facility not found.");

    const [zones, devices, monitoring] = await Promise.all([
      db.select().from(schema.facilityZone).where(eq(schema.facilityZone.facilityId, data.id)),
      db.select().from(schema.facilityDevice).where(eq(schema.facilityDevice.facilityId, data.id)),
      loadMonitoringStatus(data.id),
    ]);

    return {
      name: fac.name,
      canvasData: fac.data,
      zones: zones.map(({ data, id, name, notes }) => ({ data, id, name, notes: notes ?? "" })),
      devices: devices.map(({ data, id, name, notes, status, type, zoneId }) => ({
        data,
        id,
        name,
        notes: notes ?? "",
        status,
        type,
        zoneId,
      })),
      /** What each device is doing now. Never saved with the layout. */
      deviceStatuses: Object.fromEntries(await loadDeviceStatuses(db, data.id, devices, monitoring)),
    };
  });

/** What each of a facility's devices is doing now, for a page that stays open. */
export const getDeviceStatuses = createServerFn({ method: "GET" })
  .middleware([handleErrors])
  .validator((data: { facilityId: string }) => {
    if (!data.facilityId) throw new Error("Facility ID is required");
    return data;
  })
  .handler(async ({ data }): Promise<Record<string, DeviceStatus>> => {
    await requireFacilityAccess(data.facilityId);
    const db = createDatabase(env.DATABASE);
    const [devices, monitoring] = await Promise.all([
      db
        .select({
          id: schema.facilityDevice.id,
          type: schema.facilityDevice.type,
          status: schema.facilityDevice.status,
          data: schema.facilityDevice.data,
        })
        .from(schema.facilityDevice)
        .where(eq(schema.facilityDevice.facilityId, data.facilityId)),
      loadMonitoringStatus(data.facilityId),
    ]);
    return Object.fromEntries(await loadDeviceStatuses(db, data.facilityId, devices, monitoring));
  });

/**
 * Save the full editor state for a facility.
 *
 * - Updates facilities.data with canvas-layout metadata only.
 * - Upserts / deletes zone rows to match the incoming zones array.
 * - Upserts / deletes device rows to match the incoming devices array, preserving
 *   IDs so events, readings, and recordings keep their device.
 */
export const saveFacility = createServerFn({ method: "POST" })
  .middleware([handleErrors])
  .validator((data: SaveInput) => {
    if (!data.facilityId) throw new Error("Facility ID is required");
    if (typeof data.name !== "string" || !data.name.trim()) throw new Error("Name is required");
    if (!data.canvasData) throw new Error("Canvas data is required");
    if (!Array.isArray(data.zones)) throw new Error("Zones array is required");
    if (!Array.isArray(data.devices)) throw new Error("Devices array is required");
    // Cut instead of refused, because a facility named before the limit must still save its layout.
    return { ...data, name: data.name.trim().slice(0, MAX_FACILITY_NAME_LENGTH) };
  })
  .handler(async ({ data }) => {
    const db = createDatabase(env.DATABASE);
    await requireFacilityAccess(data.facilityId);

    const incomingZoneIds = new Set(data.zones.map((zone) => zone.id));
    const incomingDeviceIds = new Set(data.devices.map((device) => device.id));
    if (incomingZoneIds.size !== data.zones.length || incomingDeviceIds.size !== data.devices.length) {
      throw new HttpError(400, "Facility layout contains duplicate item IDs.");
    }
    if (data.devices.some((device) => device.zoneId && !incomingZoneIds.has(device.zoneId))) {
      throw new HttpError(400, "A device references a zone outside this layout.");
    }

    const [foreignZones, foreignDevices] = await Promise.all([
      incomingZoneIds.size
        ? db
            .select({ id: schema.facilityZone.id })
            .from(schema.facilityZone)
            .where(
              and(
                inArray(schema.facilityZone.id, idList(incomingZoneIds)),
                ne(schema.facilityZone.facilityId, data.facilityId),
              ),
            )
            .limit(1)
        : [],
      incomingDeviceIds.size
        ? db
            .select({ id: schema.facilityDevice.id })
            .from(schema.facilityDevice)
            .where(
              and(
                inArray(schema.facilityDevice.id, idList(incomingDeviceIds)),
                ne(schema.facilityDevice.facilityId, data.facilityId),
              ),
            )
            .limit(1)
        : [],
    ]);
    if (foreignZones.length || foreignDevices.length) {
      throw new HttpError(400, "A layout item belongs to another facility.");
    }

    // 1. Update the facility row (name + canvas layout metadata)
    //    Preserve extra fields like analyticsFeedGrid in facility.data
    const [existing] = await db
      .select({ data: schema.facility.data })
      .from(schema.facility)
      .where(eq(schema.facility.id, data.facilityId))
      .limit(1);

    const { analyticsFeedGrid } = existing?.data ?? {};

    const mergedData = {
      ...data.canvasData,
      ...(analyticsFeedGrid != null ? { analyticsFeedGrid } : {}),
    };

    // 2. Write everything in one transaction, so a failed save never leaves half a layout.
    const zones = data.zones.map(({ id, name, data: props, notes }) => ({
      id,
      facilityId: data.facilityId,
      name,
      data: props,
      notes,
    }));
    const devices = data.devices.map(({ id, zoneId, name, type, status, data: props, notes }) => ({
      id,
      facilityId: data.facilityId,
      zoneId,
      name,
      type,
      status,
      data: props,
      notes,
    }));
    await db.batch([
      db
        .update(schema.facility)
        .set({ name: data.name, data: mergedData })
        .where(eq(schema.facility.id, data.facilityId)),
      db
        .delete(schema.facilityZone)
        .where(
          and(
            eq(schema.facilityZone.facilityId, data.facilityId),
            notInArray(schema.facilityZone.id, idList(incomingZoneIds)),
          ),
        ),
      ...inChunks(zones, (chunk) =>
        db
          .insert(schema.facilityZone)
          .values(chunk)
          .onConflictDoUpdate({
            target: schema.facilityZone.id,
            setWhere: eq(schema.facilityZone.facilityId, data.facilityId),
            set: { name: sql`excluded.name`, data: sql`excluded.data`, notes: sql`excluded.notes` },
          }),
      ),
      db
        .delete(schema.facilityDevice)
        .where(
          and(
            eq(schema.facilityDevice.facilityId, data.facilityId),
            notInArray(schema.facilityDevice.id, idList(incomingDeviceIds)),
          ),
        ),
      ...inChunks(devices, (chunk) =>
        db
          .insert(schema.facilityDevice)
          .values(chunk)
          .onConflictDoUpdate({
            target: schema.facilityDevice.id,
            setWhere: eq(schema.facilityDevice.facilityId, data.facilityId),
            set: {
              zoneId: sql`excluded.zone_id`,
              name: sql`excluded.name`,
              type: sql`excluded.type`,
              status: sql`excluded.status`,
              data: sql`excluded.data`,
              notes: sql`excluded.notes`,
            },
          }),
      ),
    ]);
  });

export interface DeviceDetail {
  id: string;
  facilityId: string;
  facilityName: string;
  zoneName: string | null;
  name: string;
  type: PlacedItemType;
  status: DeviceStatus;
  data: JsonObject;
  notes: string;
}

/**
 * Fetch a single device by its ID, including the owning facility name.
 */
export const getDevice = createServerFn({ method: "GET" })
  .middleware([handleErrors])
  .validator((data: { id: string }) => {
    if (!data.id) throw new Error("Device ID is required");
    return data;
  })
  .handler(async ({ data }) => {
    const db = createDatabase(env.DATABASE);

    const [found] = await db
      .select({ device: schema.facilityDevice, facilityName: schema.facility.name, zoneName: schema.facilityZone.name })
      .from(schema.facilityDevice)
      .innerJoin(schema.facility, eq(schema.facility.id, schema.facilityDevice.facilityId))
      .leftJoin(schema.facilityZone, eq(schema.facilityZone.id, schema.facilityDevice.zoneId))
      .where(eq(schema.facilityDevice.id, data.id))
      .limit(1);
    if (!found) throw new HttpError(404, "Device not found.");

    const { device, facilityName, zoneName } = found;
    await requireFacilityAccess(device.facilityId);
    const monitoring = await loadMonitoringStatus(device.facilityId);
    const statuses = await loadDeviceStatuses(db, device.facilityId, [device], monitoring);

    return {
      id: device.id,
      facilityId: device.facilityId,
      facilityName,
      zoneName,
      name: device.name,
      type: device.type,
      status: statuses.get(device.id) ?? "unknown",
      data: device.data,
      notes: device.notes ?? "",
    } satisfies DeviceDetail;
  });

/**
 * Delete a facility and all related data:
 *   - D1 rows owned by this facility (members, zones, devices, events,
 *     attachments, segments, sensor readings, idempotency keys, detection outputs)
 *   - R2 objects for assets that are no longer referenced by any other row
 *   - Observer Durable Object storage for this facility, which stops its monitoring
 */
export const deleteFacility = createServerFn({ method: "POST" })
  .middleware([handleErrors])
  .validator((data: { id: string }) => {
    if (!data.id) throw new Error("Facility ID is required");
    return data;
  })
  .handler(async ({ data }) => {
    const db = createDatabase(env.DATABASE);
    await requireFacilityAccess(data.id);

    // 1. Stop monitoring first, so its alarm cannot keep running for a facility that no longer exists
    await env.OBSERVER.getByName(data.id).deleteAllStorage();

    // 2. Collect facility-owned asset IDs before deleting any rows
    const [segments, frames, events] = await Promise.all([
      db
        .select({ assetId: schema.videoSegment.assetId })
        .from(schema.videoSegment)
        .where(eq(schema.videoSegment.facilityId, data.id)),
      db
        .select({ assetId: schema.videoFrame.assetId })
        .from(schema.videoFrame)
        .where(eq(schema.videoFrame.facilityId, data.id)),
      db
        .select({ assetId: schema.eventAttachment.assetId })
        .from(schema.eventAttachment)
        .innerJoin(schema.facilityEvent, eq(schema.eventAttachment.eventId, schema.facilityEvent.id))
        .where(eq(schema.facilityEvent.facilityId, data.id)),
    ]);

    // 3. Delete facility-owned rows in dependency order (batch = transactional)
    await env.DATABASE.batch([
      env.DATABASE.prepare("DELETE FROM video_frames WHERE facility_id = ?").bind(data.id),
      env.DATABASE.prepare(
        "DELETE FROM event_attachments WHERE event_id IN (SELECT id FROM facility_events WHERE facility_id = ?)",
      ).bind(data.id),
      env.DATABASE.prepare("DELETE FROM facility_events WHERE facility_id = ?").bind(data.id),
      env.DATABASE.prepare("DELETE FROM sensor_readings WHERE facility_id = ?").bind(data.id),
      env.DATABASE.prepare("DELETE FROM video_segments WHERE facility_id = ?").bind(data.id),
      env.DATABASE.prepare("DELETE FROM idempotency_keys WHERE facility_id = ?").bind(data.id),
      env.DATABASE.prepare("DELETE FROM facility_devices WHERE facility_id = ?").bind(data.id),
      env.DATABASE.prepare("DELETE FROM facility_zones WHERE facility_id = ?").bind(data.id),
      env.DATABASE.prepare("DELETE FROM facility_members WHERE facility_id = ?").bind(data.id),
      env.DATABASE.prepare("DELETE FROM facilities WHERE id = ?").bind(data.id),
    ]);

    // 4. Delete the assets that nothing references anymore
    await deleteUnusedAssets(
      env,
      [...segments, ...frames, ...events].map(({ assetId }) => assetId),
    );
  });
