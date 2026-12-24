import { createServerFn } from "@tanstack/react-start";
import { env } from "cloudflare:workers";
import { and, eq, inArray, ne, notInArray, sql } from "drizzle-orm";

import { createDatabase, idList, schema } from "#/lib/database";
import { getAccessContext, requireAccessContext, requireFacilityAccess } from "#/lib/functions/access";
import { handleErrors } from "#/lib/functions/middleware";
import { HttpError } from "#/lib/http.server";
import { MAX_FACILITY_NAME_LENGTH, parseImportedFacilityLayout } from "#/lib/layouts";
import { type DeviceStatus, loadDeviceStatuses } from "#/lib/monitoring/device-status";
import { loadMonitoringStatus } from "#/lib/monitoring/monitoring-status.server";
import { isSampleAsset } from "#/lib/simulation/cctv";
import {
  type CanvasLayoutData,
  type JsonObject,
  type PlacedItem,
  type PlacedItemType,
  toCanvasData,
  toDevicePayloads,
  toZonePayloads,
} from "#/routes/(platform)/facility.$id/-helpers/types";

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
  const [[row]] = await db.batch([
    db.insert(schema.facility).values(facility).returning(),
    db.insert(schema.facilityMember).values({ facilityId: facility.id, userId }),
    ...inChunks(zones, (chunk) => db.insert(schema.facilityZone).values(chunk)),
    ...inChunks(devices, (chunk) => db.insert(schema.facilityDevice).values(chunk)),
  ]);
  return toFacilityRow(row);
}

function toFacilityRow(f: typeof schema.facility.$inferSelect, isMember = true): FacilityRow {
  return {
    id: f.id,
    name: f.name,
    data: f.data,
    isMember,
    createdAt: f.createdAt,
    updatedAt: f.updatedAt,
  };
}

// ─── Exported types ───────────────────────────────────────────────────────

export type FacilityRow = {
  id: string;
  name: string;
  data: CanvasLayoutData;
  isMember: boolean;
  createdAt: Date;
  updatedAt: Date;
};

export interface ZoneRow {
  id: string;
  name: string;
  data: JsonObject;
  notes: string;
}

export interface DeviceRow {
  id: string;
  zoneId: string | null;
  name: string;
  type: PlacedItemType;
  status: string;
  data: JsonObject;
  notes: string;
}

export interface FacilitySnapshot {
  id: string;
  name: string;
  canvasData: CanvasLayoutData;
  zones: ZoneRow[];
  devices: DeviceRow[];
  /** What each device is doing now. Never saved with the layout. */
  deviceStatuses: Record<string, DeviceStatus>;
  createdAt: Date;
  updatedAt: Date;
}

export interface SaveInput {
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
  .handler(async ({ data }) => {
    const db = createDatabase(env.DATABASE);
    const ctx = await getAccessContext();

    if (!ctx) return [];

    if (ctx.isAdmin && data?.includeAll) {
      const [facilities, memberships] = await Promise.all([
        db.select().from(schema.facility),
        db
          .select({ facilityId: schema.facilityMember.facilityId })
          .from(schema.facilityMember)
          .where(eq(schema.facilityMember.userId, ctx.userId)),
      ]);
      const memberFacilityIds = new Set(memberships.map((membership) => membership.facilityId));
      return facilities.map((facility) => toFacilityRow(facility, memberFacilityIds.has(facility.id)));
    }

    const facilities = await db
      .select({
        id: schema.facility.id,
        name: schema.facility.name,
        data: schema.facility.data,
        settings: schema.facility.settings,
        createdAt: schema.facility.createdAt,
        updatedAt: schema.facility.updatedAt,
      })
      .from(schema.facility)
      .innerJoin(schema.facilityMember, eq(schema.facility.id, schema.facilityMember.facilityId))
      .where(eq(schema.facilityMember.userId, ctx.userId));

    return facilities.map((facility) => toFacilityRow(facility));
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

    const idMap = new Map<string, string>();
    const allItems = [...sourceZones.map((z) => z.id), ...sourceDevices.map((d) => d.id)];
    for (const oldId of allItems) {
      idMap.set(oldId, crypto.randomUUID());
    }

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

    const snapshot: FacilitySnapshot = {
      id: fac.id,
      name: fac.name,
      canvasData: fac.data,
      zones: zones.map((z) => ({
        id: z.id,
        name: z.name,
        data: z.data,
        notes: z.notes ?? "",
      })),
      devices: devices.map((d) => ({
        id: d.id,
        zoneId: d.zoneId,
        name: d.name,
        type: d.type as PlacedItemType,
        status: d.status,
        data: d.data,
        notes: d.notes ?? "",
      })),
      deviceStatuses: Object.fromEntries(await loadDeviceStatuses(db, data.id, devices, monitoring)),
      createdAt: fac.createdAt,
      updatedAt: fac.updatedAt,
    };

    return snapshot;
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
 *   IDs so device_event FK references stay valid.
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

    // Return the updated snapshot
    return loadFacility({ data: { id: data.facilityId } });
  });

export interface DeviceDetail {
  id: string;
  facilityId: string;
  facilityName: string;
  zoneId: string | null;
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

    const [device] = await db
      .select()
      .from(schema.facilityDevice)
      .where(eq(schema.facilityDevice.id, data.id))
      .limit(1);

    if (!device) throw new HttpError(404, "Device not found.");

    await requireFacilityAccess(device.facilityId);

    const [[fac], [zone], statuses] = await Promise.all([
      db
        .select({ name: schema.facility.name })
        .from(schema.facility)
        .where(eq(schema.facility.id, device.facilityId))
        .limit(1),
      db
        .select({ name: schema.facilityZone.name })
        .from(schema.facilityZone)
        .where(eq(schema.facilityZone.id, device.zoneId ?? ""))
        .limit(1),
      loadMonitoringStatus(device.facilityId).then((monitoring) =>
        loadDeviceStatuses(db, device.facilityId, [device], monitoring),
      ),
    ]);

    return {
      id: device.id,
      facilityId: device.facilityId,
      facilityName: fac?.name ?? "Unknown Facility",
      zoneId: device.zoneId,
      zoneName: zone?.name ?? null,
      name: device.name,
      type: device.type as PlacedItemType,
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

    const facilityAssetIds = new Set<string>();
    for (const s of segments) facilityAssetIds.add(s.assetId);
    for (const f of frames) facilityAssetIds.add(f.assetId);
    for (const a of events) facilityAssetIds.add(a.assetId);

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

    // 4. Delete the assets that nothing references anymore. Shared samples belong to every facility, never to one.
    const candidates = [...facilityAssetIds].filter((id) => !isSampleAsset(id));
    if (candidates.length > 0) {
      const ids = idList(candidates);
      const references = await Promise.all([
        db
          .select({ assetId: schema.videoSegment.assetId })
          .from(schema.videoSegment)
          .where(inArray(schema.videoSegment.assetId, ids)),
        db
          .select({ assetId: schema.videoFrame.assetId })
          .from(schema.videoFrame)
          .where(inArray(schema.videoFrame.assetId, ids)),
        db
          .select({ assetId: schema.eventAttachment.assetId })
          .from(schema.eventAttachment)
          .where(inArray(schema.eventAttachment.assetId, ids)),
      ]);
      const referenced = new Set(references.flat().map((row) => row.assetId));
      const orphans = candidates.filter((id) => !referenced.has(id));
      // R2 deletes at most 1,000 objects per call.
      for (let i = 0; i < orphans.length; i += 1000) await env.BUCKET.delete(orphans.slice(i, i + 1000));
      if (orphans.length > 0) await db.delete(schema.asset).where(inArray(schema.asset.id, idList(orphans)));
    }

    return { success: true };
  });
