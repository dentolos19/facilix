import { createServerFn } from "@tanstack/react-start";
import { env } from "cloudflare:workers";
import { and, desc, eq } from "drizzle-orm";

import { createDatabase, schema } from "#/lib/database";
import { requireFacilityAccess } from "#/lib/functions/access";
import { handleErrors } from "#/lib/functions/middleware";
import { rowLimit } from "#/lib/functions/query";
import { getPlugin } from "#/lib/monitoring/plugins";

/** A detection from the vision model. */
export interface RecordingDetection {
  label: string;
  confidence: number;
  box?: {
    xmin: number;
    ymin: number;
    xmax: number;
    ymax: number;
  };
  atSec?: number;
  frameIndex?: number;
  trackId?: string;
  classId?: number;
  /** Raw vision prediction geometry (center-based coordinates and detection ID). */
  prediction?: {
    x: number;
    y: number;
    width: number;
    height: number;
    detectionId?: string;
  };
  /** Source image dimensions that the prediction coordinates are relative to. */
  image?: {
    width: number;
    height: number;
  };
}

/** An anomaly with timestamp for playback timeline. */
export interface RecordingAnomaly {
  label: string;
  confidence: number;
  atSec: number;
  box?: {
    xmin: number;
    ymin: number;
    xmax: number;
    ymax: number;
  };
}

/** Per-plugin detection result stored in segment data. */
export interface RecordingPluginResult {
  pluginId: string;
  pluginName: string;
  workflowId: string;
  detectionCounts?: Record<string, number>;
  maxCount?: number;
  operationalState?: "clear" | "breach" | "available" | "occupied" | "active";
  thresholdAlert?: boolean;
  threshold?: {
    exceeded: boolean;
    count: number;
    threshold: number;
    operator: string;
    thresholdMode: string;
  };
}

/** A threshold alert stored in segment data. */
export interface RecordingAlert {
  pluginId: string;
  pluginName: string;
  category?: "security" | "compliance" | "operations" | "hygiene" | "safety";
  kind?: "count-threshold" | "object-enters" | "object-leaves" | "scene-match";
  description?: string;
  count?: number;
  threshold?: number;
  operator?: string;
  thresholdMode?: string;
  severity: string;
}

export interface RecordingSceneResult {
  pluginId: string;
  pluginName: string;
  category?: "security" | "compliance" | "operations" | "hygiene" | "safety";
  summary: string | null;
  operationalState?: "normal" | "attention";
  alertMatches?: Array<{
    description: string;
    matched: boolean;
    confidence?: number;
    severity: string;
  }>;
}

export interface RecordingRow {
  id: string;
  assetId: string;
  facilityId: string;
  deviceId: string;
  durationSec: number | null;
  startedAt: Date;
  endedAt: Date | null;
  createdAt: Date;
  /** Model detections and an optional OpenRouter scene summary. */
  data: {
    source?: string;
    analysisVersion?: number;
    workflowExecutions?: Array<{ workflowId: string; pluginIds: string[] }>;
    detectionVideo?: {
      fps: number;
      frameCount: number;
      decodedFrameCount?: number;
      frameInterval: number;
      attemptedFrameCount?: number;
      sampledFrameCount?: number;
      failedFrameCount?: number;
      circuitOpen?: boolean;
      processingDurationMs?: number;
      requestTimeoutSec?: number;
      maxConcurrency?: number;
    };
    detections?: RecordingDetection[];
    detectionCounts?: Record<string, number>;
    anomalies?: RecordingAnomaly[];
    pluginResults?: RecordingPluginResult[];
    sceneResults?: RecordingSceneResult[];
    sceneAnalysis?: { durationMs: number; requestCount: number; pluginCount: number };
    processing?: { partial: boolean; failedFrameCount: number; skippedFrameCount: number; circuitOpen: boolean };
    matchedAlerts?: RecordingAlert[];
    alertState?: Record<string, string>;
    alerts?: RecordingAlert[];
    sceneSummary?: string | null;
    analyzedAt?: string;
  } | null;
}

function toRecording(row: typeof schema.videoSegment.$inferSelect): RecordingRow {
  return {
    id: row.id,
    assetId: row.assetId,
    facilityId: row.facilityId,
    deviceId: row.deviceId,
    durationSec: row.durationSec,
    startedAt: row.startedAt,
    endedAt: row.endedAt,
    createdAt: row.createdAt,
    data: (row.data ?? null) as RecordingRow["data"],
  };
}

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

    return rows.map(toRecording);
  });

// ─── Video Frames ──────────────────────────────────────────────────────────

export interface VideoFrameRow {
  id: string;
  assetId: string;
  segmentId: string;
  pluginId: string;
  workflowId: string;
  outputName: string;
  frameIndex: number;
  atSec: number;
  detections: RecordingDetection[];
  image: { width: number; height: number };
  createdAt: Date;
}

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

    return rows
      .filter((row) => getPlugin(row.pluginId) !== undefined)
      .map((row): VideoFrameRow => ({
        id: row.id,
        assetId: row.assetId,
        segmentId: row.segmentId,
        pluginId: row.pluginId,
        workflowId: row.workflowId,
        outputName: row.outputName,
        frameIndex: row.frameIndex,
        atSec: row.atSec,
        detections: row.detections as unknown as RecordingDetection[],
        image: row.image,
        createdAt: row.createdAt,
      }));
  });
