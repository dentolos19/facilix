/**
 * Simulated CCTV feeds.
 *
 * Each sample in `samples/videos.json` is prepared by `scripts/samples.ts` into
 * a loop whose period is a multiple of {@link SEGMENT_SEC}, cut into 30 s
 * chunks and 1 fps frames, and uploaded to R2 under `samples/{id}/`. A feed is
 * "live" by mapping the wall clock onto the loop, so every viewer and the
 * recorder see the same moment without any running process.
 */

import catalog from "../../../samples/videos.json";

export const SEGMENT_SEC = 30;
export const SAMPLE_PREFIX = "samples/";

export interface SimulationStream {
  name: string;
  label: string;
  description: string;
  tags: string[];
  periodSec: number;
  chunkCount: number;
  url: string;
}

interface CatalogEntry {
  id: string;
  label: string;
  description: string;
  tags: string[];
  periodSec?: number;
}

const STREAMS: SimulationStream[] = (catalog.videos as CatalogEntry[])
  .filter((video) => typeof video.periodSec === "number" && video.periodSec >= SEGMENT_SEC)
  .map((video) => {
    const periodSec = video.periodSec as number;
    return {
      name: video.id,
      label: video.label,
      description: video.description,
      tags: video.tags,
      periodSec,
      chunkCount: Math.floor(periodSec / SEGMENT_SEC),
      url: simulationStreamUrl(video.id),
    };
  });

const STREAMS_BY_NAME = new Map(STREAMS.map((stream) => [stream.name, stream]));

export function listSimulationStreams(): SimulationStream[] {
  return STREAMS;
}

export function getSimulationStream(name: unknown): SimulationStream | undefined {
  return typeof name === "string" ? STREAMS_BY_NAME.get(name) : undefined;
}

export function simulationStreamUrl(name: string): string {
  return `/samples/${encodeURIComponent(name)}`;
}

// ---------------------------------------------------------------------------
// R2 keys
// ---------------------------------------------------------------------------

export function isSampleAsset(key: string): boolean {
  return key.startsWith(SAMPLE_PREFIX);
}

export function sampleLoopKey(name: string): string {
  return `${SAMPLE_PREFIX}${name}/loop.mp4`;
}

export function sampleChunkKey(name: string, chunk: number): string {
  return `${SAMPLE_PREFIX}${name}/chunks/${chunk}.mp4`;
}

export function sampleFrameKey(name: string, second: number): string {
  return `${SAMPLE_PREFIX}${name}/frames/${second}.jpg`;
}

export function sampleCacheKey(name: string, kind: string, cacheId: string, chunk: number): string {
  return `${SAMPLE_PREFIX}${name}/${kind}/${cacheId}/${chunk}.json`;
}

// ---------------------------------------------------------------------------
// Clock
// ---------------------------------------------------------------------------

/** Position in the loop, in seconds, that is live at `atMs`. */
export function loopOffsetSec(periodSec: number, atMs: number): number {
  return (atMs / 1000) % periodSec;
}

/** The clock-aligned segment window that contains `atMs`. */
export function segmentWindow(atMs: number): { index: number; startMs: number; endMs: number } {
  const index = Math.floor(atMs / (SEGMENT_SEC * 1000));
  const startMs = index * SEGMENT_SEC * 1000;
  return { index, startMs, endMs: startMs + SEGMENT_SEC * 1000 };
}

/** The pre-cut chunk that plays during the segment starting at `startMs`. */
export function sampleChunkIndex(stream: Pick<SimulationStream, "chunkCount">, startMs: number): number {
  return segmentWindow(startMs).index % stream.chunkCount;
}

/** The 1 fps frame seconds, relative to the loop, that belong to a chunk. */
export function sampleChunkFrames(chunk: number): number[] {
  return Array.from({ length: SEGMENT_SEC }, (_, i) => chunk * SEGMENT_SEC + i);
}
