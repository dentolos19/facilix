import { createServerFn } from "@tanstack/react-start";
import { env } from "cloudflare:workers";
import { and, desc, eq, getTableColumns, inArray, lt } from "drizzle-orm";

import { createDatabase, idList, schema } from "#/lib/database";
import type { FacilityProcess } from "#/lib/database/schema";
import { requireAccessContext, requireFacilityAccess } from "#/lib/functions/access";
import { handleErrors } from "#/lib/functions/middleware";
import { cursorDate, rowLimit } from "#/lib/functions/query";
import { isRecord, type JsonObject } from "#/lib/json";

export const PROCESS_STATUSES = [
  "queued",
  "running",
  "waiting",
  "paused",
  "errored",
  "terminated",
  "complete",
  "unknown",
] as const satisfies FacilityProcess["status"][];

export type FacilityProcessStatus = FacilityProcess["status"];

export type FacilityProcessRow = FacilityProcess & { facilityName: string; deviceName: string };

type ProcessQuery = {
  facilityId?: string;
  status?: FacilityProcessStatus;
  limit?: number;
  before?: string;
};

const FINISHED_STATUSES = new Set<FacilityProcessStatus>(["complete", "errored", "terminated"]);

function normalizeStatus(status: Awaited<ReturnType<WorkflowInstance["status"]>>["status"]): FacilityProcessStatus {
  if (status === "waitingForPause") return "waiting";
  if (status === "rollingBack") return "unknown";
  return status;
}

async function reconcileProcessStatuses(rows: FacilityProcessRow[]): Promise<FacilityProcessRow[]> {
  const db = createDatabase(env.DATABASE);

  return Promise.all(
    rows.map(async (row) => {
      // A finished process never changes, so only the others cost a request to Cloudflare.
      if (FINISHED_STATUSES.has(row.status)) return row;
      try {
        const instance = await env.PROCESSOR.get(row.id);
        const live = await instance.status();
        const status = normalizeStatus(live.status);
        const output = isRecord(live.output) ? (live.output as JsonObject) : null;
        const error = live.error ?? null;
        const unchanged =
          row.status === status &&
          JSON.stringify(row.error) === JSON.stringify(error) &&
          JSON.stringify(row.output) === JSON.stringify(output);

        if (!unchanged) {
          const completedAt = FINISHED_STATUSES.has(status) ? (row.completedAt ?? new Date()) : null;
          await db
            .update(schema.facilityProcess)
            .set({ status, error, output, completedAt, updatedAt: new Date() })
            .where(eq(schema.facilityProcess.id, row.id));
          return { ...row, status, error, output, completedAt, updatedAt: new Date() };
        }

        return row;
      } catch {
        // Retained process records remain visible if Cloudflare has expired the instance.
        return row;
      }
    }),
  );
}

async function queryProcesses(query: ProcessQuery, facilityIds?: string[]): Promise<FacilityProcessRow[]> {
  const db = createDatabase(env.DATABASE);
  const conditions = [];

  if (query.facilityId) conditions.push(eq(schema.facilityProcess.facilityId, query.facilityId));
  if (query.status) conditions.push(eq(schema.facilityProcess.status, query.status));
  if (query.before) conditions.push(lt(schema.facilityProcess.createdAt, cursorDate(query.before)));
  if (facilityIds) conditions.push(inArray(schema.facilityProcess.facilityId, idList(facilityIds)));

  const rows = await db
    .select({
      ...getTableColumns(schema.facilityProcess),
      facilityName: schema.facility.name,
      deviceName: schema.facilityDevice.name,
    })
    .from(schema.facilityProcess)
    .innerJoin(schema.facility, eq(schema.facilityProcess.facilityId, schema.facility.id))
    .innerJoin(schema.facilityDevice, eq(schema.facilityProcess.deviceId, schema.facilityDevice.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(schema.facilityProcess.createdAt))
    .limit(rowLimit(query.limit, 100, 200));

  return reconcileProcessStatuses(rows);
}

export const getFacilityProcesses = createServerFn({ method: "GET" })
  .middleware([handleErrors])
  .validator((data: Omit<ProcessQuery, "facilityId"> & { facilityId: string }) => {
    if (!data.facilityId) throw new Error("Facility ID is required");
    if (data.status && !PROCESS_STATUSES.includes(data.status)) throw new Error("Invalid process status");
    return data;
  })
  .handler(async ({ data }) => {
    await requireFacilityAccess(data.facilityId);
    return queryProcesses(data);
  });

export const getAccessibleFacilityProcesses = createServerFn({ method: "GET" })
  .middleware([handleErrors])
  .validator((data?: ProcessQuery) => {
    if (data?.status && !PROCESS_STATUSES.includes(data.status)) throw new Error("Invalid process status");
    return data ?? {};
  })
  .handler(async ({ data }) => {
    const context = await requireAccessContext();
    const db = createDatabase(env.DATABASE);
    const memberships = await db
      .select({ facilityId: schema.facilityMember.facilityId })
      .from(schema.facilityMember)
      .where(eq(schema.facilityMember.userId, context.userId));
    const facilityIds = memberships.map((membership) => membership.facilityId);
    if (facilityIds.length === 0) return [];
    return queryProcesses(data, facilityIds);
  });
