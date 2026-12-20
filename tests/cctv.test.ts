import { describe, expect, test } from "bun:test";

import {
  getSimulationStream,
  listSimulationStreams,
  loopOffsetSec,
  sampleChunkFrames,
  sampleChunkIndex,
  sampleChunkKey,
  SEGMENT_SEC,
  segmentWindow,
} from "../src/lib/simulation/cctv";

describe("sample catalog", () => {
  test("every sample has a loop period that is a whole number of segments", () => {
    const streams = listSimulationStreams();
    expect(streams).toHaveLength(25);
    for (const stream of streams) {
      expect(stream.periodSec % SEGMENT_SEC).toBe(0);
      expect(stream.chunkCount).toBe(stream.periodSec / SEGMENT_SEC);
      expect(stream.url).toBe(`/samples/${stream.name}`);
    }
  });

  test("looks streams up by name only", () => {
    expect(getSimulationStream("factory-floor")?.name).toBe("factory-floor");
    expect(getSimulationStream("missing")).toBeUndefined();
    expect(getSimulationStream(42)).toBeUndefined();
  });
});

describe("clock", () => {
  test("segment windows are aligned to the 30 s clock", () => {
    const at = Date.UTC(2026, 11, 20, 10, 15, 47, 250);
    const window = segmentWindow(at);
    expect(window.startMs).toBe(Date.UTC(2026, 11, 20, 10, 15, 30));
    expect(window.endMs - window.startMs).toBe(SEGMENT_SEC * 1000);
    expect(segmentWindow(window.startMs).index).toBe(window.index);
    expect(segmentWindow(window.endMs).index).toBe(window.index + 1);
  });

  test("the recorded chunk is the part of the loop that was live", () => {
    for (const stream of listSimulationStreams()) {
      for (let i = 0; i < 50; i++) {
        const startMs = segmentWindow(Date.UTC(2026, 11, 20) + i * 7_919_000).startMs;
        const chunk = sampleChunkIndex(stream, startMs);
        expect(chunk).toBeGreaterThanOrEqual(0);
        expect(chunk).toBeLessThan(stream.chunkCount);
        expect(loopOffsetSec(stream.periodSec, startMs)).toBeCloseTo(chunk * SEGMENT_SEC, 6);
      }
    }
  });

  test("a chunk's frames are its 30 seconds of the loop", () => {
    expect(sampleChunkFrames(2)).toEqual(Array.from({ length: 30 }, (_, i) => 60 + i));
    expect(sampleChunkKey("parking-lot", 3)).toBe("samples/parking-lot/chunks/3.mp4");
  });
});
