/**
 * Vision model client.
 *
 * Runs a vision workflow on a segment's sampled frames through the serverless
 * REST API (`POST /{workspace}/workflows/{workflow}`), one request per frame.
 * The limits match the former Python container: 4 requests in flight, a 15 s
 * request timeout, 1 retry on 429, 5xx or network errors, a 100 s budget per
 * segment, and a circuit breaker when a whole batch fails.
 */

import type { PluginWorkflowConfig } from "./plugins";

export const ROBOFLOW_API_BASE = "https://serverless.roboflow.com";
export const MAX_CONCURRENCY = 4;
export const FRAME_RETRIES = 1;
export const REQUEST_TIMEOUT_SEC = 15;
export const VIDEO_BUDGET_SEC = 100;

/** `fetch`, narrowed to the call signature so tests can pass a plain function. */
export type Fetcher = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

/** A normalized object detection result from the workflow. */
export interface WorkflowDetection {
  /** Detected class label (lowercase). */
  label: string;
  /** Confidence score (0-1). */
  confidence: number;
  /** Bounding box in absolute pixel coordinates (top-left + bottom-right). */
  box?: {
    xmin: number;
    ymin: number;
    xmax: number;
    ymax: number;
  };
  /** Timestamp in seconds within the video segment (if available). */
  atSec?: number;
  /** Frame index within the video (if available). */
  frameIndex?: number;
  /** Tracking ID for multi-frame tracking (if available). */
  trackId?: string;
  /** Class ID returned by the model, if available. */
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

/** Raw vision model prediction shape. */
interface RawDetection {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  confidence?: number;
  class?: string;
  class_id?: number;
  detection_id?: string;
  time?: number;
  timestamp?: number;
  frame_index?: number;
  frame_id?: number;
  tracker_id?: string;
  track_id?: string;
  [key: string]: unknown;
}

/** Sampling and inference metadata for playback alignment. */
export interface DetectionVideoMeta {
  fps: number;
  frameCount: number;
  decodedFrameCount?: number;
  frameInterval: number;
  attemptedFrameCount?: number;
  sampledFrameCount?: number;
  failedFrameCount?: number;
  skippedFrameCount?: number;
  circuitOpen?: boolean;
  processingDurationMs?: number;
  requestTimeoutSec?: number;
  queueWaitTimeoutSec?: number;
  videoBudgetSec?: number;
  maxConcurrency?: number;
  cached?: boolean;
}

/** A sampled frame's detection output. */
export interface DetectionFrame {
  /** Frame index within the segment's sampled frames. */
  frameIndex: number;
  /** Timestamp in seconds within the segment. */
  atSec: number;
  /** Asset id of the frame image in R2. */
  assetId: string;
  /** Size of the frame image in bytes. */
  size: number;
  /** Normalized detections for this frame. */
  detections: WorkflowDetection[];
  /** Source image dimensions that the detections are relative to. */
  image: { width: number; height: number };
}

/** Result of video object detection including metadata. */
export interface VideoDetectionResult {
  detections: WorkflowDetection[];
  detectionOutputs: DetectionFrame[];
  video: DetectionVideoMeta | null;
}

// ── Frame sources ──────────────────────────────────────────────────────────

/** A sampled frame that can be loaded as JPEG bytes. */
export interface SourceFrame {
  frameIndex: number;
  atSec: number;
  assetId: string;
  load(): Promise<Uint8Array>;
}

/**
 * Where a segment's frames come from. Simulated cameras read pre-extracted
 * sample frames; a real camera source would extract them from its recording,
 * for example with the Media Transformations binding.
 */
export interface FrameSource {
  fps: number;
  frameCount: number;
  frames(): SourceFrame[];
}

// ── Detection ──────────────────────────────────────────────────────────────

/** Options for running object detection on a segment's frames. */
export interface RunFrameDetectionOptions {
  source: FrameSource;
  pluginWorkflow: PluginWorkflowConfig;
  apiKey: string;
  apiBase?: string;
  fetcher?: Fetcher;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

/**
 * Runs the vision workflow on every frame and returns all detections,
 * unfiltered, so the result can be cached and filtered per plugin.
 */
export async function runFrameObjectDetection(options: RunFrameDetectionOptions): Promise<VideoDetectionResult> {
  const {
    source,
    pluginWorkflow,
    apiKey,
    apiBase = ROBOFLOW_API_BASE,
    // Workers throws "Illegal invocation" when fetch is called as a method of another object.
    fetcher = (input, init) => fetch(input, init),
    now = Date.now,
    sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  } = options;
  if (!apiKey) throw new Error("ROBOFLOW_API_KEY is not configured");

  const startedAt = now();
  const frames = source.frames();
  const outputs: DetectionFrame[] = [];
  let attempted = 0;
  let failed = 0;
  let skipped = 0;
  let circuitOpen = false;
  let lastError = "";

  for (let i = 0; i < frames.length; i += MAX_CONCURRENCY) {
    const batch = frames.slice(i, i + MAX_CONCURRENCY);
    if (!hasInferenceBudget(now() - startedAt)) {
      skipped += frames.length - i;
      circuitOpen = true;
      break;
    }
    attempted += batch.length;
    const results = await Promise.all(
      batch.map((frame) => detectFrame(frame, pluginWorkflow, { apiKey, apiBase, fetcher, sleep })),
    );
    for (const result of results) {
      if ("error" in result) {
        failed += 1;
        lastError = result.error;
      } else outputs.push(result);
    }
    if (results.every((result) => "error" in result)) {
      skipped += frames.length - i - batch.length;
      circuitOpen = true;
      break;
    }
  }

  if (attempted > 0 && failed === attempted) {
    throw new Error(`Vision inference failed for all ${attempted} sampled frames: ${lastError}`);
  }

  return {
    detections: outputs.flatMap((frame) => frame.detections),
    detectionOutputs: outputs,
    video: {
      fps: source.fps,
      frameCount: source.frameCount,
      decodedFrameCount: frames.length,
      frameInterval: Math.max(1, Math.round(source.frameCount / Math.max(1, frames.length))),
      attemptedFrameCount: attempted,
      sampledFrameCount: outputs.length,
      failedFrameCount: failed,
      skippedFrameCount: skipped,
      circuitOpen,
      processingDurationMs: now() - startedAt,
      requestTimeoutSec: REQUEST_TIMEOUT_SEC,
      videoBudgetSec: VIDEO_BUDGET_SEC,
      maxConcurrency: MAX_CONCURRENCY,
    },
  };
}

/** Whether a worst-case request, with retries, still fits in the budget. */
export function hasInferenceBudget(elapsedMs: number): boolean {
  const retryDelaySec = Array.from({ length: FRAME_RETRIES }, (_, attempt) => 2 ** attempt).reduce((a, b) => a + b, 0);
  const requestBudgetSec = REQUEST_TIMEOUT_SEC * (FRAME_RETRIES + 1) + retryDelaySec;
  return elapsedMs / 1000 < VIDEO_BUDGET_SEC - requestBudgetSec;
}

/** Keeps detections at or above `minConfidence`, and only `classFilter` labels when given. */
export function filterDetections(
  detections: WorkflowDetection[],
  minConfidence = 0.4,
  classFilter?: string[],
): WorkflowDetection[] {
  const allowed = classFilter?.length ? new Set(classFilter.map((label) => label.toLowerCase())) : null;
  return detections.filter((d) => d.confidence >= minConfidence && (!allowed || allowed.has(d.label)));
}

export function filterDetectionResult(
  result: VideoDetectionResult,
  minConfidence?: number,
  classFilter?: string[],
): VideoDetectionResult {
  const detectionOutputs = result.detectionOutputs.map((frame) => ({
    ...frame,
    detections: filterDetections(frame.detections, minConfidence, classFilter),
  }));
  return {
    detections: detectionOutputs.flatMap((frame) => frame.detections),
    detectionOutputs,
    video: result.video,
  };
}

async function detectFrame(
  frame: SourceFrame,
  workflow: PluginWorkflowConfig,
  options: { apiKey: string; apiBase: string; fetcher: Fetcher; sleep: (ms: number) => Promise<void> },
): Promise<DetectionFrame | { error: string }> {
  let bytes: Uint8Array;
  try {
    bytes = await frame.load();
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
  const url = `${options.apiBase.replace(/\/$/, "")}/${workflow.workspaceName}/workflows/${workflow.workflowId}`;
  const body = JSON.stringify({
    api_key: options.apiKey,
    inputs: { [workflow.inputName]: { type: "base64", value: toBase64(bytes) } },
  });

  for (let attempt = 0; attempt <= FRAME_RETRIES; attempt++) {
    try {
      const response = await options.fetcher(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_SEC * 1000),
      });
      if (response.ok) {
        const parsed = parseFrameResponse(await response.json(), workflow, frame, jpegSize(bytes));
        return {
          frameIndex: frame.frameIndex,
          atSec: frame.atSec,
          assetId: frame.assetId,
          size: bytes.byteLength,
          ...parsed,
        };
      }
      // Never echo the response body: it can repeat the request, API key included.
      const error = `HTTP ${response.status}`;
      const retryable = response.status === 429 || response.status >= 500;
      if (!retryable || attempt >= FRAME_RETRIES) return { error };
    } catch (error) {
      if (attempt >= FRAME_RETRIES) return { error: error instanceof Error ? error.message : String(error) };
    }
    await options.sleep(2 ** attempt * 1000);
  }
  return { error: "No attempts made." };
}

// ── REST response parsing ──────────────────────────────────────────────────

/** Parses a workflow response into detections plus the image size they are relative to. */
export function parseFrameResponse(
  result: unknown,
  workflow: PluginWorkflowConfig,
  frame: { frameIndex: number; atSec: number },
  fallbackImage: { width: number; height: number },
): { detections: WorkflowDetection[]; image: { width: number; height: number } } {
  // Workflows commonly return a top-level list; some versions return an object.
  let outputs: unknown[];
  if (Array.isArray(result)) outputs = result;
  else if (isRecord(result)) {
    const nested = result.outputs ?? result.output ?? [result];
    outputs = Array.isArray(nested) ? nested : [nested];
  } else outputs = [];

  const names = new Set(workflow.dataOutputNames ?? [workflow.inputName, "detections", "predictions", "count"]);
  names.add("detections");
  names.add("predictions");

  const raw: RawDetection[] = [];
  let image: { width: number; height: number } | undefined;
  for (const output of outputs) {
    if (!isRecord(output)) continue;
    for (const [name, value] of Object.entries(output)) {
      if (name === "count" || !names.has(name)) continue;
      if (!image && isRecord(value) && isRecord(value.image)) {
        const { width, height } = value.image;
        if (typeof width === "number" && typeof height === "number") image = { width, height };
      }
      raw.push(...extractDetections(value));
    }
  }

  const resolvedImage = image ?? fallbackImage;
  // Each request is one frame, so the frame's own index and time always apply.
  const detections = raw
    .map((prediction) => toDetection(prediction, frame, resolvedImage))
    .filter((d): d is WorkflowDetection => d !== null)
    .map((d) => ({ ...d, frameIndex: frame.frameIndex, atSec: frame.atSec }));
  return { detections, image: resolvedImage };
}

/** Reads a JPEG's dimensions from its start-of-frame marker. */
export function jpegSize(bytes: Uint8Array): { width: number; height: number } {
  let i = 2;
  while (i + 9 < bytes.length) {
    if (bytes[i] !== 0xff) {
      i++;
      continue;
    }
    const marker = bytes[i + 1];
    const length = (bytes[i + 2] << 8) | bytes[i + 3];
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: (bytes[i + 5] << 8) | bytes[i + 6], width: (bytes[i + 7] << 8) | bytes[i + 8] };
    }
    i += 2 + length;
  }
  return { width: 0, height: 0 };
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

function extractDetections(value: unknown): RawDetection[] {
  if (Array.isArray(value)) return value.filter(isRecord) as RawDetection[];
  if (!isRecord(value)) return [];

  if (Array.isArray(value.value)) return value.value.filter(isRecord) as RawDetection[];
  if (isRecord(value.value)) return extractDetections(value.value);

  if (Array.isArray(value.detections)) return value.detections.filter(isRecord) as RawDetection[];
  if (isRecord(value.detections)) return extractDetections(value.detections);

  if (Array.isArray(value.predictions)) return value.predictions.filter(isRecord) as RawDetection[];
  if (isRecord(value.predictions)) return extractDetections(value.predictions);

  return [];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object";
}

/** Normalize a raw vision model prediction into our shared detection shape. */
function toDetection(
  p: RawDetection,
  fallback: { frameIndex?: number; atSec?: number },
  imageMeta?: WorkflowDetection["image"],
): WorkflowDetection | null {
  if (typeof p.confidence !== "number") return null;

  const label = String(p.class ?? "unknown").toLowerCase();
  const confidence = p.confidence;

  let box: WorkflowDetection["box"] | undefined;
  let rawLocal: WorkflowDetection["prediction"] | undefined;
  if (
    typeof p.x === "number" &&
    typeof p.y === "number" &&
    typeof p.width === "number" &&
    typeof p.height === "number"
  ) {
    box = {
      xmin: p.x - p.width / 2,
      ymin: p.y - p.height / 2,
      xmax: p.x + p.width / 2,
      ymax: p.y + p.height / 2,
    };
    rawLocal = {
      x: p.x,
      y: p.y,
      width: p.width,
      height: p.height,
      detectionId: typeof p.detection_id === "string" ? p.detection_id : undefined,
    };
  }

  return {
    label,
    confidence,
    box,
    atSec: typeof p.time === "number" ? p.time : typeof p.timestamp === "number" ? p.timestamp : fallback.atSec,
    frameIndex:
      typeof p.frame_index === "number"
        ? p.frame_index
        : typeof p.frame_id === "number"
          ? p.frame_id
          : fallback.frameIndex,
    trackId: typeof p.tracker_id === "string" ? p.tracker_id : typeof p.track_id === "string" ? p.track_id : undefined,
    classId: typeof p.class_id === "number" ? p.class_id : undefined,
    prediction: rawLocal,
    image: imageMeta,
  };
}
