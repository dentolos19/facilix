import { describe, expect, test } from "bun:test";

import { PRUNE_BATCH_SIZE, pruneExpired, RETENTION_DAYS, retentionCutoff } from "../src/lib/retention";
import { createTestBucket, createTestD1 } from "./helpers/d1";

const NOW = Date.UTC(2026, 11, 20, 3, 0, 0);
const DAY = 86_400_000;
const OLD = NOW - (RETENTION_DAYS + 1) * DAY;
const RECENT = NOW - (RETENTION_DAYS - 1) * DAY;

function fixture() {
  const { d1, sqlite } = createTestD1();
  const bucket = createTestBucket();
  const run = (query: string, ...params: Array<string | number | null>) => sqlite.query(query).run(...params);
  const count = (table: string) => (sqlite.query(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;

  // Reference data, which retention never touches.
  run(
    "INSERT INTO users (id, name, email, email_verified, created_at, updated_at) VALUES ('u', 'U', 'u@x', 1, ?, ?)",
    OLD,
    OLD,
  );
  run("INSERT INTO facilities (id, name, data, created_at, updated_at) VALUES ('f', 'F', '{}', ?, ?)", OLD, OLD);
  run(
    "INSERT INTO facility_devices (id, facility_id, name, type, status, data, created_at, updated_at) VALUES ('d', 'f', 'D', 'camera', 'ok', '{}', ?, ?)",
    OLD,
    OLD,
  );

  const asset = (id: string) => {
    bucket.store.set(id, new Uint8Array([1]));
    run(
      "INSERT INTO assets (id, name, type, size, hash, created_at, updated_at) VALUES (?, ?, 'x', 1, '', ?, ?)",
      id,
      id,
      OLD,
      OLD,
    );
  };
  const reading = (id: string, timestamp: number) =>
    run(
      "INSERT INTO sensor_readings (id, facility_id, device_id, sensor_type, value, unit, timestamp, created_at) VALUES (?, 'f', 'd', 't', 1, 'C', ?, ?)",
      id,
      timestamp,
      timestamp,
    );
  const event = (id: string, createdAt: number) =>
    run(
      "INSERT INTO facility_events (id, facility_id, device_id, severity, type, message, data, created_at, updated_at) VALUES (?, 'f', 'd', 'info', 't', 'm', '{}', ?, ?)",
      id,
      createdAt,
      createdAt,
    );
  const attachment = (id: string, eventId: string, assetId: string) =>
    run(
      "INSERT INTO event_attachments (id, event_id, asset_id, kind, variant, created_at) VALUES (?, ?, ?, 'image', ?, 0)",
      id,
      eventId,
      assetId,
      id,
    );
  const segment = (id: string, assetId: string, createdAt: number) =>
    run(
      "INSERT INTO video_segments (id, asset_id, facility_id, device_id, started_at, created_at) VALUES (?, ?, 'f', 'd', ?, ?)",
      id,
      assetId,
      createdAt,
      createdAt,
    );
  const frame = (id: string, segmentId: string, assetId: string) =>
    run(
      "INSERT INTO video_frames (id, asset_id, segment_id, facility_id, device_id, plugin_id, workflow_id, output_name, frame_index, at_sec, detections, image, created_at) VALUES (?, ?, ?, 'f', 'd', 'p', 'w', 'o', 0, 0, '[]', '{}', 0)",
      id,
      assetId,
      segmentId,
    );
  const process = (id: string, segmentId: string) =>
    run(
      "INSERT INTO facility_processes (id, facility_id, device_id, segment_id, kind, name, status, created_at, updated_at) VALUES (?, 'f', 'd', ?, 'segment', 'n', 'complete', 0, 0)",
      id,
      segmentId,
    );
  const key = (id: string, createdAt: number) =>
    run(
      "INSERT INTO idempotency_keys (id, facility_id, device_id, action, result, created_at) VALUES (?, 'f', 'd', 'segment', '\"\"', ?)",
      id,
      createdAt,
    );

  return {
    env: { DATABASE: d1, BUCKET: bucket },
    bucket,
    count,
    asset,
    reading,
    event,
    attachment,
    segment,
    frame,
    process,
    key,
  };
}

describe("retention", () => {
  test("keeps thirty days", () => {
    expect(RETENTION_DAYS).toBe(30);
    expect(retentionCutoff(NOW)).toBe(NOW - 30 * DAY);
  });

  test("deletes expired history and keeps recent rows and reference data", async () => {
    const t = fixture();
    t.reading("old-reading", OLD);
    t.reading("new-reading", RECENT);
    t.key("old-key", OLD);
    t.key("new-key", RECENT);
    t.event("old-event", OLD);
    t.event("new-event", RECENT);

    const round = await pruneExpired(t.env, NOW);

    expect(round).toMatchObject({ sensorReadings: 1, idempotencyKeys: 1, events: 1, segments: 0, done: true });
    expect(t.count("sensor_readings")).toBe(1);
    expect(t.count("idempotency_keys")).toBe(1);
    expect(t.count("facility_events")).toBe(1);
    expect([t.count("users"), t.count("facilities"), t.count("facility_devices")]).toEqual([1, 1, 1]);
  });

  test("deletes expired segments with their frames, processes, and orphaned R2 objects", async () => {
    const t = fixture();
    for (const id of ["old-video", "old-frame", "new-video"]) t.asset(id);
    t.segment("old-segment", "old-video", OLD);
    t.frame("old-frame-row", "old-segment", "old-frame");
    t.process("old-process", "old-segment");
    t.segment("new-segment", "new-video", RECENT);
    t.process("new-process", "new-segment");

    const round = await pruneExpired(t.env, NOW);

    expect(round).toMatchObject({ segments: 1, assets: 2 });
    expect([t.count("video_segments"), t.count("video_frames"), t.count("facility_processes")]).toEqual([1, 0, 1]);
    expect([...t.bucket.store.keys()]).toEqual(["new-video"]);
    expect(t.count("assets")).toBe(1);
  });

  test("keeps an asset that a recent row still references", async () => {
    const t = fixture();
    t.asset("shared");
    t.event("old-event", OLD);
    t.attachment("old-attachment", "old-event", "shared");
    t.event("new-event", RECENT);
    t.attachment("new-attachment", "new-event", "shared");

    await pruneExpired(t.env, NOW);

    expect(t.count("event_attachments")).toBe(1);
    expect(t.bucket.store.has("shared")).toBe(true);
    expect(t.count("assets")).toBe(1);
  });

  test("never deletes the shared samples", async () => {
    const t = fixture();
    t.asset("samples/lobby/loop.mp4");
    t.segment("old-segment", "samples/lobby/loop.mp4", OLD);

    await pruneExpired(t.env, NOW);

    expect(t.count("video_segments")).toBe(0);
    expect(t.bucket.store.has("samples/lobby/loop.mp4")).toBe(true);
    expect(t.count("assets")).toBe(1);
  });

  test("works through a backlog in bounded rounds", async () => {
    const t = fixture();
    for (let i = 0; i < PRUNE_BATCH_SIZE + 10; i++) t.reading(`old-${i}`, OLD);

    const first = await pruneExpired(t.env, NOW);
    expect(first).toMatchObject({ sensorReadings: PRUNE_BATCH_SIZE, done: false });
    expect(t.count("sensor_readings")).toBe(10);

    const second = await pruneExpired(t.env, NOW);
    expect(second).toMatchObject({ sensorReadings: 10, done: true });
    expect(t.count("sensor_readings")).toBe(0);
  });
});
