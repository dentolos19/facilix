import { describe, expect, mock, test } from "bun:test";

import type { PluginWorkflowConfig } from "../src/lib/monitoring/plugins";
import {
  filterDetectionResult,
  type FrameSource,
  hasInferenceBudget,
  jpegSize,
  parseFrameResponse,
  runFrameObjectDetection,
} from "../src/lib/monitoring/roboflow";
import { cachedSampleResult, createSampleFrameSource } from "../src/lib/simulation/frames";
import { createTestBucket } from "./helpers/d1";

const WORKFLOW: PluginWorkflowConfig = {
  workspaceName: "workspace",
  workflowId: "detect-people",
  inputName: "image",
  dataOutputNames: ["image", "detections", "count"],
};

/** The smallest JPEG header a parser needs: SOI, then SOF0 for 1280x720. */
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x02, 0xd0, 0x05, 0x00, 0x03]);

function source(count: number): FrameSource {
  return {
    fps: 1,
    frameCount: count,
    frames: () =>
      Array.from({ length: count }, (_, i) => ({
        frameIndex: i,
        atSec: i,
        assetId: `frames/${i}.jpg`,
        load: async () => JPEG,
      })),
  };
}

const prediction = (cls: string, confidence: number) => ({
  class: cls,
  confidence,
  x: 100,
  y: 50,
  width: 20,
  height: 10,
});
const workflowResponse = (...predictions: unknown[]) => [
  { count: predictions.length, detections: { image: { width: 640, height: 360 }, predictions } },
];

const noSleep = async () => {};

describe("Roboflow requests", () => {
  test("posts each frame as base64 and parses the workflow output", async () => {
    const requests: Array<{
      url: string;
      body: { api_key: string; inputs: { image: { type: string; value: string } } };
    }> = [];
    const fetcher = (async (url: string, init: RequestInit) => {
      requests.push({ url, body: JSON.parse(String(init.body)) });
      return Response.json(workflowResponse(prediction("Person", 0.9)));
    }) as unknown as typeof fetch;

    const result = await runFrameObjectDetection({
      source: source(3),
      pluginWorkflow: WORKFLOW,
      apiKey: "key",
      fetcher,
      sleep: noSleep,
    });

    expect(requests).toHaveLength(3);
    expect(requests[0].url).toBe("https://serverless.roboflow.com/workspace/workflows/detect-people");
    expect(requests[0].body.api_key).toBe("key");
    expect(requests[0].body.inputs.image.type).toBe("base64");
    expect(new Uint8Array(Buffer.from(requests[0].body.inputs.image.value, "base64"))).toEqual(JPEG);

    expect(result.detectionOutputs.map((frame) => frame.frameIndex)).toEqual([0, 1, 2]);
    expect(result.detections[2]).toMatchObject({
      label: "person",
      confidence: 0.9,
      frameIndex: 2,
      atSec: 2,
      box: { xmin: 90, ymin: 45, xmax: 110, ymax: 55 },
      image: { width: 640, height: 360 },
    });
    expect(result.video).toMatchObject({ sampledFrameCount: 3, failedFrameCount: 0, circuitOpen: false, fps: 1 });
  });

  test("retries once on 429 or 5xx and never on other errors", async () => {
    const statuses = [429, 200, 400, 503, 503];
    const fetcher = mock(async () => {
      const status = statuses.shift() ?? 200;
      return status === 200 ? Response.json(workflowResponse()) : new Response("nope", { status });
    });
    const sleep = mock(noSleep);
    const one = (n: number): FrameSource => ({
      ...source(1),
      frames: () =>
        source(n)
          .frames()
          .slice(n - 1),
    });

    const first = await runFrameObjectDetection({
      source: one(1),
      pluginWorkflow: WORKFLOW,
      apiKey: "k",
      fetcher: fetcher as unknown as typeof fetch,
      sleep,
    });
    expect(first.video?.sampledFrameCount).toBe(1);
    expect(sleep).toHaveBeenCalledWith(1000);

    // 400 is final; then 503 twice exhausts the retry.
    const both = await Promise.allSettled([
      runFrameObjectDetection({
        source: one(1),
        pluginWorkflow: WORKFLOW,
        apiKey: "k",
        fetcher: fetcher as unknown as typeof fetch,
        sleep,
      }),
      runFrameObjectDetection({
        source: one(1),
        pluginWorkflow: WORKFLOW,
        apiKey: "k",
        fetcher: fetcher as unknown as typeof fetch,
        sleep,
      }),
    ]);
    expect(both.every((result) => result.status === "rejected")).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(5);
  });

  test("opens the circuit when a whole batch fails", async () => {
    let calls = 0;
    const fetcher = (async () => {
      calls++;
      return calls <= 4 ? Response.json(workflowResponse()) : new Response("down", { status: 500 });
    }) as unknown as typeof fetch;
    const result = await runFrameObjectDetection({
      source: source(12),
      pluginWorkflow: WORKFLOW,
      apiKey: "k",
      fetcher,
      sleep: noSleep,
    });
    expect(result.video).toMatchObject({
      sampledFrameCount: 4,
      failedFrameCount: 4,
      skippedFrameCount: 4,
      circuitOpen: true,
    });
  });

  test("stops starting batches once the 100 s budget cannot fit another request", async () => {
    expect(hasInferenceBudget(68_000)).toBe(true);
    expect(hasInferenceBudget(69_000)).toBe(false);

    let clock = 0;
    const fetcher = (async () => {
      clock += 40_000;
      return Response.json(workflowResponse());
    }) as unknown as typeof fetch;
    const result = await runFrameObjectDetection({
      source: source(12),
      pluginWorkflow: WORKFLOW,
      apiKey: "k",
      fetcher,
      sleep: noSleep,
      now: () => clock,
    });
    // Each batch of four requests advances the fake clock by 160 s.
    expect(result.video).toMatchObject({ attemptedFrameCount: 4, skippedFrameCount: 8, circuitOpen: true });
  });

  test("requires an API key", async () => {
    await expect(runFrameObjectDetection({ source: source(1), pluginWorkflow: WORKFLOW, apiKey: "" })).rejects.toThrow(
      "ROBOFLOW_API_KEY",
    );
  });
});

describe("Roboflow parsing", () => {
  test("accepts object responses and falls back to the frame's size", () => {
    const parsed = parseFrameResponse(
      { outputs: [{ detections: [prediction("car", 0.5)], ignored: [prediction("dog", 1)] }] },
      WORKFLOW,
      { frameIndex: 4, atSec: 4 },
      jpegSize(JPEG),
    );
    expect(parsed.image).toEqual({ width: 1280, height: 720 });
    expect(parsed.detections.map((d) => d.label)).toEqual(["car"]);
  });

  test("filters by confidence and class per plugin without losing frames", () => {
    const result = {
      detections: [],
      detectionOutputs: [
        {
          frameIndex: 0,
          atSec: 0,
          assetId: "a",
          size: 1,
          image: { width: 1, height: 1 },
          detections: [
            { label: "person", confidence: 0.9 },
            { label: "person", confidence: 0.2 },
            { label: "car", confidence: 0.8 },
          ],
        },
      ],
      video: null,
    };
    const filtered = filterDetectionResult(result, 0.4, ["Person"]);
    expect(filtered.detectionOutputs).toHaveLength(1);
    expect(filtered.detections).toEqual([{ label: "person", confidence: 0.9 }]);
  });
});

describe("sample frames and caches", () => {
  test("reads a chunk's 30 frames from R2", async () => {
    const bucket = createTestBucket({ "samples/dock/frames/31.jpg": JPEG });
    const frames = createSampleFrameSource(bucket, { name: "dock", chunk: 1 }).frames();
    expect(frames).toHaveLength(30);
    expect(frames[1]).toMatchObject({ frameIndex: 1, atSec: 1, assetId: "samples/dock/frames/31.jpg" });
    expect(await frames[1].load()).toEqual(JPEG);
    await expect(frames[0].load()).rejects.toThrow("not uploaded");
  });

  test("computes once, then serves the cached result", async () => {
    const bucket = createTestBucket();
    const compute = mock(async () => ({ answer: 42 }));
    const sample = { name: "dock", chunk: 2 };

    expect(await cachedSampleResult(bucket, sample, "detections", "abc", compute)).toEqual({
      value: { answer: 42 },
      cached: false,
    });
    expect(await cachedSampleResult(bucket, sample, "detections", "abc", compute)).toEqual({
      value: { answer: 42 },
      cached: true,
    });
    expect(compute).toHaveBeenCalledTimes(1);
    expect([...bucket.store.keys()]).toEqual(["samples/dock/detections/abc/2.json"]);
  });

  test("does not cache partial results", async () => {
    const bucket = createTestBucket();
    const compute = mock(async () => null);
    await cachedSampleResult(bucket, { name: "dock", chunk: 0 }, "summary", "x", compute, Boolean);
    await cachedSampleResult(bucket, { name: "dock", chunk: 0 }, "summary", "x", compute, Boolean);
    expect(compute).toHaveBeenCalledTimes(2);
    expect(bucket.store.size).toBe(0);
  });
});
