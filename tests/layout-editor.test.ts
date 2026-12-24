import { describe, expect, test } from "bun:test";

import type { RecordingRow, VideoFrameRow } from "#/lib/functions/recordings";
import type { Incident } from "#/lib/monitoring/incidents";
import { deselectRemoved, findEvent, selectItem } from "#/lib/monitoring/selection";
import type { PlacedItem } from "#/lib/placed-items";
import {
  describeDetections,
  framesOf,
  frameTime,
  locate,
  toSegments,
} from "#/routes/(platform)/device.$id/-helpers/timeline";
import { LayoutHistory } from "#/routes/(platform)/facility.$id/-helpers/history";
import { contrast, darkenHex, lightenHex, readableHex } from "#/routes/(platform)/facility.$id/-helpers/utils";
import { fitViewport, revealItem, toMapPoint, zoomViewport } from "#/routes/(platform)/facility.$id/-helpers/viewport";
import { feedLayouts } from "#/routes/(platform)/manage.$id/-helpers/feed-layouts";

function item(id: string, overrides: Partial<PlacedItem> = {}): PlacedItem {
  return {
    height: 36,
    id,
    name: id,
    notes: "",
    props: {},
    status: "online",
    type: "Sensor",
    width: 36,
    x: 0,
    y: 0,
    zoneId: null,
    ...overrides,
  } as PlacedItem;
}

describe("undo and redo", () => {
  test("restore each edit in order", () => {
    const history = new LayoutHistory();
    const first = [item("a")];
    const second = [item("a", { x: 10 })];
    history.record(first);
    expect(history.undo(second)?.[0].x).toBe(0);
    expect(history.redo(first)?.[0].x).toBe(10);
    expect(history.redo(second)).toBeNull();
  });

  test("typing counts as one edit until it pauses", () => {
    const history = new LayoutHistory();
    history.record([item("a", { name: "" })], "a:name", 0);
    history.record([item("a", { name: "D" })], "a:name", 100);
    history.record([item("a", { name: "Do" })], "a:name", 5000);
    expect(history.undo([item("a", { name: "Door" })])?.[0].name).toBe("Do");
    expect(history.undo([item("a", { name: "Do" })])?.[0].name).toBe("");
    expect(history.canUndo).toBe(false);
  });

  test("a new edit drops what could be redone, and saved steps do not change with the layout", () => {
    const history = new LayoutHistory();
    const items = [item("a", { props: { threshold: 1 } })];
    history.record(items);
    items[0].props.threshold = 2;
    expect(history.undo(items)?.[0].props.threshold).toBe(1);
    expect(history.canRedo).toBe(true);
    history.record(items);
    expect(history.canRedo).toBe(false);
  });
});

describe("map view", () => {
  const size = { height: 600, width: 800 };

  test("the whole layout fits on the screen", () => {
    const zone = item("z", { height: 2000, type: "Zone", width: 4000, x: 1000, y: 500 });
    const viewport = fitViewport([zone], size);
    for (const [corner, limit] of [
      [zone.x * viewport.scale + viewport.x, 0],
      [zone.y * viewport.scale + viewport.y, 0],
      [-((zone.x + zone.width) * viewport.scale + viewport.x), -size.width],
      [-((zone.y + zone.height) * viewport.scale + viewport.y), -size.height],
    ]) {
      expect(corner).toBeGreaterThan(limit);
    }
    expect(fitViewport([], size)).toEqual({ scale: 1, x: 0, y: 0 });
  });

  test("an item behind a panel moves into view, and one already in view stays", () => {
    const viewport = { scale: 1, x: 0, y: 0 };
    const hidden = revealItem(viewport, item("camera", { x: 390, y: 100 }), { height: 300, width: 300 });
    expect(hidden).toEqual({ scale: 1, x: -130, y: 0 });
    expect(revealItem(viewport, item("camera", { x: 100, y: 100 }), { height: 300, width: 300 })).toEqual(viewport);
  });

  test("zooming keeps the point under the pointer in place", () => {
    const viewport = { scale: 1, x: 30, y: -20 };
    const anchor = { x: 200, y: 150 };
    const zoomed = zoomViewport(viewport, 2, anchor);
    expect(zoomed.scale).toBe(2);
    expect(toMapPoint(zoomed, anchor)).toEqual(toMapPoint(viewport, anchor));
    expect(zoomViewport(viewport, 1000, anchor).scale).toBe(4);
  });
});

test("a zone name can be read in the color of its zone", () => {
  for (const color of ["#000000", "#78716c", "#a16207", "#dc2626", "#2563eb", "#facc15", "#ffffff"]) {
    expect(contrast(readableHex(color, true), darkenHex(color, 0.8))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(readableHex(color, false), lightenHex(color, 0.85))).toBeGreaterThanOrEqual(4.5);
  }
});

test("a selection follows a repeated event and drops a removed device", () => {
  const event = { id: "new", occurrences: [{ id: "new" }, { id: "old" }] } as unknown as Incident;
  expect(findEvent([event], "old")).toBe(event);
  expect(findEvent([event], "other")).toBeUndefined();
  expect(selectItem({ id: "z", type: "Zone" })).toEqual({ kind: "zone", zoneId: "z" });
  expect(deselectRemoved(selectItem({ id: "d", type: "CCTV" }), new Set(["d"]))).toBeNull();
  expect(deselectRemoved(selectItem({ id: "d", type: "CCTV" }), new Set(["e"]))).toEqual({
    deviceId: "d",
    kind: "device",
  });
});

describe("feed layout", () => {
  test("keeps the saved places, forgets removed devices, and puts new ones below", () => {
    const saved = {
      lg: [
        { h: 4, i: "cam", w: 12, x: 0, y: 0 },
        { h: 4, i: "gone", w: 3, x: 0, y: 4 },
      ],
    };
    const layouts = feedLayouts(["cam"], ["new"], saved);
    expect(Object.keys(layouts)).toEqual(["lg", "md", "sm"]);
    expect(layouts.lg.map(({ i, y }) => [i, y])).toEqual([
      ["cam", 0],
      ["new", 4],
    ]);
  });

  test("default places never overlap or leave the grid", () => {
    const { lg } = feedLayouts(["a", "b", "c"], ["d", "e", "f", "g", "h"], {});
    for (const one of lg) {
      expect(one.x + one.w).toBeLessThanOrEqual(12);
      for (const other of lg) {
        if (one === other) continue;
        const isApart =
          one.x + one.w <= other.x ||
          other.x + other.w <= one.x ||
          one.y + one.h <= other.y ||
          other.y + other.h <= one.y;
        expect(isApart).toBe(true);
      }
    }
  });
});

describe("playback timeline", () => {
  const recording = (id: string, minute: number, durationSec: number | null) =>
    ({ durationSec, id, startedAt: new Date(2026, 0, 1, 0, minute) }) as unknown as RecordingRow;
  const frame = (id: string, overrides: Partial<VideoFrameRow>) =>
    ({
      assetId: id,
      atSec: 0,
      createdAt: new Date(0),
      detections: [],
      id,
      segmentId: "r1",
      ...overrides,
    }) as VideoFrameRow;

  test("joins recordings from oldest to newest and skips unfinished ones", () => {
    const segments = toSegments([recording("r2", 5, 20), recording("r1", 1, 30), recording("r3", 9, null)]);
    expect(segments.map(({ end, recording: { id }, start }) => [id, start, end])).toEqual([
      ["r1", 0, 30],
      ["r2", 30, 50],
    ]);
    expect(locate(segments, 29.5)).toEqual({ index: 0, offset: 29.5 });
    expect(locate(segments, 30)).toEqual({ index: 1, offset: 0 });
    expect(locate(segments, 99).index).toBe(1);
    expect(locate([], 0)).toEqual({ index: 0, offset: 0 });
  });

  test("a frame shared by two plugins shows once with the detections of both", () => {
    const person = { confidence: 0.9, frameIndex: 1, label: "person" } as VideoFrameRow["detections"][number];
    const truck = { confidence: 0.8, frameIndex: 1, label: "truck" } as VideoFrameRow["detections"][number];
    const frames = framesOf("r1", [
      frame("late", { atSec: 20 }),
      frame("shared", { atSec: 10, detections: [person] }),
      frame("shared", { atSec: 10, detections: [person, truck] }),
      frame("other", { segmentId: "r2" }),
    ]);
    expect(frames.map(({ assetId }) => assetId)).toEqual(["shared", "late"]);
    expect(describeDetections(frames[0])).toBe("Person, Truck");
    expect(describeDetections(frame("f", { detections: [person, person] }))).toBe("Person ×2");
  });

  test("a frame is dated by when it was filmed", () => {
    const recordings = new Map([["r1", recording("r1", 1, 30)]]);
    expect(frameTime(frame("f", { atSec: 10 }), recordings)).toEqual(new Date(2026, 0, 1, 0, 1, 10));
    expect(frameTime(frame("f", { segmentId: "gone" }), recordings)).toEqual(new Date(0));
  });
});
