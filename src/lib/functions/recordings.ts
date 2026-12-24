import { createServerFn } from "@tanstack/react-start";
import { env } from "cloudflare:workers";
import { and, desc, eq } from "drizzle-orm";

import { createDatabase, schema } from "#/lib/database";
import { requireFacilityAccess } from "#/lib/functions/access";
import { handleErrors } from "#/lib/functions/middleware";
import { rowLimit } from "#/lib/functions/query";
import type { LogSeverity } from "#/lib/monitoring/event-types";
import { getPlugin } from "#/lib/monitoring/plugins";

type SegmentRow = typeof schema.videoSegment.$inferSelect;

export interface RecordingRow extends Omit<SegmentRow, "data"> {
  /** The parts of the saved analysis that the pages show. The processor writes more than this. */
  data: {
    analyzedAt?: string;
    detectionCounts?: Record<string, number>;
    matchedAlerts?: { severity: LogSeverity }[];
    sceneResults?: { summary: string | null }[];
  };
}

export type VideoFrameRow = typeof schema.videoFrame.$inferSelect;

/**
 * Get the most recent video segments for a specific CCTV device.
 * Results are newest-first, limited to `limit` (default 50, max 200).
 */
export const getDeviceRecordings = createServerFn({ method: "GET" })
  .middleware([handleErrors])
  .validator((data: { facilityId: string; deviceId: string; limit?: number }) => {
    if (!data.facilityId) throw new Error("Facility ID is required");
    if (!data.deviceId) throw new Error("Device ID is required");
    return data;
  })
  .handler(async ({ data }) => {
    const db = createDatabase(env.DATABASE);
    await requireFacilityAccess(data.facilityId);
    const limit = rowLimit(data.limit, 50, 200);

    const rows = await db
      .select()
      .from(schema.videoSegment)
      .where(and(eq(schema.videoSegment.facilityId, data.facilityId), eq(schema.videoSegment.deviceId, data.deviceId)))
      .orderBy(desc(schema.videoSegment.createdAt))
      .limit(limit);

    return rows as RecordingRow[];
  });

/**
 * Get vision prediction outputs for a device, newest-first.
 * Limited to `limit` rows (default 100, max 500).
 */
export const getDeviceDetections = createServerFn({ method: "GET" })
  .middleware([handleErrors])
  .validator((data: { facilityId: string; deviceId: string; limit?: number }) => {
    if (!data.facilityId) throw new Error("Facility ID is required");
    if (!data.deviceId) throw new Error("Device ID is required");
    return data;
  })
  .handler(async ({ data }) => {
    const db = createDatabase(env.DATABASE);
    await requireFacilityAccess(data.facilityId);
    const limit = rowLimit(data.limit, 100, 500);

    const rows = await db
      .select()
      .from(schema.videoFrame)
      .where(and(eq(schema.videoFrame.facilityId, data.facilityId), eq(schema.videoFrame.deviceId, data.deviceId)))
      .orderBy(desc(schema.videoFrame.createdAt))
      .limit(limit);

    return rows.filter((row) => getPlugin(row.pluginId) !== undefined);
  });
