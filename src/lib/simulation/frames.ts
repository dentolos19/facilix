/**
 * Frame sources and result caches for simulated CCTV feeds.
 *
 * A simulated segment is a pre-cut sample chunk, so its frames are the
 * chunk's pre-extracted 1 fps frames, and any model output for it can be
 * cached in R2 and reused every time the loop comes around.
 */

import type { FrameSource } from "#/lib/monitoring/roboflow";

import { sampleCacheKey, sampleChunkFrames, sampleFrameKey, SEGMENT_SEC } from "./cctv";

export interface SampleRef {
  name: string;
  chunk: number;
}

export function createSampleFrameSource(bucket: R2Bucket, sample: SampleRef): FrameSource {
  return {
    fps: 1,
    frameCount: SEGMENT_SEC,
    frames: () =>
      sampleChunkFrames(sample.chunk).map((second, frameIndex) => {
        const assetId = sampleFrameKey(sample.name, second);
        return {
          frameIndex,
          atSec: frameIndex,
          assetId,
          async load() {
            const object = await bucket.get(assetId);
            if (!object) throw new Error(`Sample frame ${assetId} is not uploaded.`);
            return new Uint8Array(await object.arrayBuffer());
          },
        };
      }),
  };
}

/** A short, stable id for whatever produced a cached result. */
export async function cacheId(parts: unknown): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(parts)));
  return [...new Uint8Array(digest).slice(0, 8)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Returns the cached result for a sample chunk, or computes and caches it.
 * `shouldCache` keeps partial results, such as a run cut short by the
 * circuit breaker, out of the cache.
 */
export async function cachedSampleResult<T>(
  bucket: R2Bucket,
  sample: SampleRef,
  kind: string,
  id: string,
  compute: () => Promise<T>,
  shouldCache: (value: T) => boolean = () => true,
): Promise<{ value: T; cached: boolean }> {
  const key = sampleCacheKey(sample.name, kind, id, sample.chunk);
  const hit = await bucket.get(key);
  if (hit) return { value: (await hit.json()) as T, cached: true };

  const value = await compute();
  if (shouldCache(value)) {
    await bucket.put(key, JSON.stringify(value), { httpMetadata: { contentType: "application/json" } });
  }
  return { value, cached: false };
}
