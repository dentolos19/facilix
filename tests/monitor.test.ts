import { beforeEach, describe, expect, mock, test } from "bun:test";

import {
  buildMonitorConfig,
  dueSensors,
  HEARTBEAT_SEC,
  heartbeatEvent,
  initialMonitorState,
  type MonitorConfig,
  type MonitorContext,
  nextAlarmAt,
  pollIntervalMs,
  readSensor,
  retryDelayMs,
  runMonitorTick,
  segmentIds,
  sensorEvent,
  type SensorTarget,
} from "#/lib/monitoring/monitor";
import { getSimulationStream, sampleChunkIndex, sampleChunkKey, segmentWindow } from "#/lib/simulation/cctv";

import { createTestBucket, createTestD1 } from "./helpers/d1";

const NOW = Date.UTC(2026, 11, 20, 10, 0, 10);

function sensor(overrides: Partial<SensorTarget> = {}): SensorTarget {
  return {
    id: "device-1",
    name: "Cold Room",
    dataSource: "http-pull",
    sensorType: "temperature",
    pullUrl: "https://sensor.test/latest",
    simulationDeviceId: "",
    pollIntervalMs: 30_000,
    threshold: 0,
    unit: "°C",
    ...overrides,
  };
}

function jsonFetch(body: unknown, status = 200): typeof fetch {
  return (async () => Response.json(body, { status })) as unknown as typeof fetch;
}

describe("HTTP pull", () => {
  test("reads a numeric value with battery and signal", async () => {
    const read = await readSensor(sensor(), NOW, jsonFetch({ value: 4.2, batteryPct: 80, signalRssiDbm: -60 }));
    expect(read).toEqual({ value: 4.2, status: "ok", extra: { batteryPct: 80, signalRssiDbm: -60 } });
  });

  test("accepts zero and numeric text, and only reads the value field", async () => {
    expect((await readSensor(sensor(), NOW, jsonFetch({ value: 0 }))).value).toBe(0);
    expect((await readSensor(sensor(), NOW, jsonFetch({ value: "7.5" }))).value).toBe(7.5);
    expect((await readSensor(sensor(), NOW, jsonFetch({ reading: 7.5 }))).status).toBe("missing_value");
  });

  test("rejects missing and non-finite values", async () => {
    expect(await readSensor(sensor(), NOW, jsonFetch({}))).toMatchObject({ value: null, status: "missing_value" });
    expect(await readSensor(sensor(), NOW, jsonFetch({ value: null }))).toMatchObject({ status: "missing_value" });
    expect(await readSensor(sensor(), NOW, jsonFetch({ value: "NaN" }))).toMatchObject({ status: "invalid_value" });
    expect(await readSensor(sensor(), NOW, jsonFetch({ value: "" }))).toMatchObject({ status: "invalid_value" });
    expect(await readSensor(sensor(), NOW, jsonFetch({ value: { x: 1 } }))).toMatchObject({ status: "invalid_value" });
  });

  test("reports HTTP and network failures", async () => {
    expect(await readSensor(sensor(), NOW, jsonFetch({}, 503))).toMatchObject({ value: null, status: "http_503" });
    const failing = (async () => {
      throw new Error("connection refused");
    }) as unknown as typeof fetch;
    expect(await readSensor(sensor(), NOW, failing)).toMatchObject({ value: null, status: "connection refused" });
  });

  test("an error event leaves out the key a sensor's address can hold", () => {
    const target = sensor({ pullUrl: "https://user:pass@sensor.test/latest?key=secret" });
    const { data } = sensorEvent(target, { value: null, status: "http_401", extra: {} }, NOW);
    expect(data.pullUrl).toBe("https://sensor.test/latest");
  });

  test("only fetches web addresses, and reads no more than a sensor would send", async () => {
    const fetcher = mock(jsonFetch({ value: 1, padding: "x".repeat(100_000) })) as unknown as typeof fetch;
    for (const pullUrl of ["file:///etc/passwd", "data:application/json,{}", "sensor.local"]) {
      expect(await readSensor(sensor({ pullUrl }), NOW, fetcher)).toMatchObject({ status: "invalid_url" });
    }
    expect(fetcher).not.toHaveBeenCalled();
    expect(await readSensor(sensor(), NOW, fetcher)).toMatchObject({
      value: null,
      status: "The content is too large.",
    });
  });

  test("push-only and unconfigured sources are never polled", async () => {
    const fetcher = mock(jsonFetch({ value: 1 })) as unknown as typeof fetch;
    expect(await readSensor(sensor({ dataSource: "http-push" }), NOW, fetcher)).toMatchObject({ status: "push_only" });
    expect(await readSensor(sensor({ pullUrl: "" }), NOW, fetcher)).toMatchObject({ status: "no_source" });
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe("sensor events", () => {
  test("alerts only above a positive threshold", () => {
    const read = { value: 9, status: "ok", extra: {} };
    expect(sensorEvent(sensor({ threshold: 8 }), read, NOW)).toMatchObject({
      type: "sensor:alert",
      severity: "warn",
      message: "Temperature is 9°C, above the limit of 8°C",
    });
    expect(sensorEvent(sensor({ threshold: 9 }), read, NOW).type).toBe("sensor:reading");
    expect(sensorEvent(sensor({ threshold: 0 }), read, NOW).message).toBe("Temperature is 9°C");
  });

  test("an unreadable sensor is an error event", () => {
    const event = sensorEvent(sensor(), { value: null, status: "http_500", extra: {} }, NOW);
    expect(event).toMatchObject({ type: "sensor:error", severity: "error", data: { status: "http_500" } });
  });

  test("the heartbeat carries the uptime in seconds", () => {
    const state = initialMonitorState("facility-1", NOW);
    const event = heartbeatEvent(state, NOW + 125_900);
    expect(event).toMatchObject({ type: "monitoring:heartbeat", deviceId: "facility-1", data: { uptimeSec: 125 } });
  });
});

describe("schedule", () => {
  const config: MonitorConfig = {
    cctv: [{ id: "camera-1", name: "Dock", stream: getSimulationStream("factory-floor") }],
    sensors: [sensor({ id: "a" }), sensor({ id: "b", dataSource: "http-push" })],
  };

  test("starts with sensors due now, the next segment boundary and a heartbeat", () => {
    const state = initialMonitorState("facility-1", NOW);
    expect(state.segmentAt).toBe(segmentWindow(NOW).endMs);
    expect(state.heartbeatAt).toBe(NOW + HEARTBEAT_SEC * 1000);
    expect(dueSensors(state, config.sensors, NOW).map((s) => s.id)).toEqual(["a", "b"]);
    expect(nextAlarmAt(state, config, NOW)).toBe(NOW + 1);
  });

  test("waits for the earliest task, ignoring push-only sensors", () => {
    const state = { ...initialMonitorState("facility-1", NOW), sensorAt: { a: NOW + 25_000, b: NOW + 1_000 } };
    expect(nextAlarmAt(state, config, NOW)).toBe(segmentWindow(NOW).endMs);
    expect(nextAlarmAt(state, { ...config, cctv: [] }, NOW)).toBe(NOW + 25_000);
  });

  test("backs off exponentially after failures, up to a minute", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 10].map(retryDelayMs)).toEqual([
      2_000, 4_000, 8_000, 16_000, 32_000, 60_000, 60_000, 60_000,
    ]);
    const state = { ...initialMonitorState("facility-1", NOW), retryAt: NOW + 4_000 };
    expect(nextAlarmAt(state, config, NOW)).toBe(NOW + 4_000);
  });

  test("clamps poll intervals", () => {
    expect(pollIntervalMs(undefined)).toBe(30_000);
    expect(pollIntervalMs("abc")).toBe(30_000);
    expect(pollIntervalMs(1)).toBe(5_000);
    expect(pollIntervalMs(60)).toBe(60_000);
    expect(pollIntervalMs(1e9)).toBe(3_600_000);
  });

  test("builds targets from device rows", () => {
    const built = buildMonitorConfig([
      { id: "c", name: "Cam", type: "CCTV", data: { simulationStream: "parking-lot" } },
      { id: "s", name: "Temp", type: "Sensor", data: { sensorDataSource: " HTTP-Pull ", threshold: "x" } },
      { id: "z", name: "Zone", type: "Zone", data: {} },
    ] as Parameters<typeof buildMonitorConfig>[0]);
    expect(built.cctv[0].stream?.name).toBe("parking-lot");
    expect(built.sensors[0]).toMatchObject({ dataSource: "http-pull", threshold: 0, pollIntervalMs: 30_000 });
  });

  test("segment ids are valid Workflow instance ids", () => {
    const { processId } = segmentIds("device/with spaces", 12);
    expect(processId).toMatch(/^[\w-]{1,100}$/);
  });
});

describe("monitor tick", () => {
  let ctx: MonitorContext;
  let sqlite: ReturnType<typeof createTestD1>["sqlite"];
  let broadcasts: string[];
  let created: Array<{ id: string; params: Record<string, unknown> }>;
  const stream = getSimulationStream("factory-floor");
  if (!stream) throw new Error("factory-floor sample missing from the catalog");

  beforeEach(() => {
    const db = createTestD1();
    sqlite = db.sqlite;
    sqlite.exec(
      `INSERT INTO facilities (id, name, data, settings, created_at, updated_at) VALUES ('f1', 'Plant', '{}', '{}', 0, 0)`,
    );
    for (const [id, type] of [
      ["cam", "CCTV"],
      ["s1", "Sensor"],
      ["s2", "Sensor"],
    ]) {
      sqlite
        .query(
          `INSERT INTO facility_devices (id, facility_id, name, type, status, data, created_at, updated_at) VALUES (?, 'f1', ?, ?, 'online', '{}', 0, 0)`,
        )
        .run(id, id, type);
    }
    broadcasts = [];
    created = [];
    const window = segmentWindow(segmentWindow(NOW + 30_000).startMs - 1);
    const chunkKey = sampleChunkKey(stream.name, sampleChunkIndex(stream, window.startMs));
    ctx = {
      env: {
        DATABASE: db.d1,
        BUCKET: createTestBucket({ [chunkKey]: new Uint8Array(2048) }),
        PROCESSOR: {
          create: async (options: { id: string; params: Record<string, unknown> }) => {
            created.push(options);
            return {};
          },
        } as unknown as Env["PROCESSOR"],
      },
      observer: {
        recordEvent: async (_deviceId: string, type: string) => {
          broadcasts.push(type);
          return { success: true };
        },
      },
      fetcher: jsonFetch({ value: 12.5 }),
    };
  });

  const events = () =>
    sqlite.query("SELECT type, device_id AS deviceId FROM facility_events ORDER BY created_at").all() as Array<{
      type: string;
      deviceId: string | null;
    }>;

  test("polls due sensors, records readings and reschedules them", async () => {
    const state = initialMonitorState("f1", NOW);
    const config: MonitorConfig = { cctv: [], sensors: [sensor({ id: "s1", threshold: 10 })] };
    const next = await runMonitorTick(ctx, state, config, NOW);

    expect(events().map((e) => e.type)).toEqual(["sensor:alert"]);
    expect(broadcasts).toEqual(["sensor:alert"]);
    const [reading] = sqlite.query("SELECT value, source, timestamp FROM sensor_readings").all() as Array<{
      value: number;
      source: string;
      timestamp: number;
    }>;
    expect(reading).toEqual({ value: 12.5, source: "http-pull", timestamp: NOW });
    expect(next.sensorAt.s1).toBe(NOW + 30_000);
  });

  test("a sensor that hangs does not hold up the others", async () => {
    const finished: string[] = [];
    const answers: Array<() => void> = [];
    ctx.fetcher = async (input) => {
      if (String(input).endsWith("/slow")) await new Promise<void>((resolve) => answers.push(resolve));
      finished.push(String(input));
      answers.forEach((answer) => answer());
      return Response.json({ value: 1 });
    };
    const sensors = [
      sensor({ id: "s1", pullUrl: "https://sensor.test/slow" }),
      sensor({ id: "s2", pullUrl: "https://sensor.test/fast" }),
    ];
    await runMonitorTick(ctx, initialMonitorState("f1", NOW), { cctv: [], sensors }, NOW);
    expect(finished).toEqual(["https://sensor.test/fast", "https://sensor.test/slow"]);
    expect(events()).toHaveLength(2);
  });

  test("posts a heartbeat when due", async () => {
    const state = initialMonitorState("f1", NOW);
    const later = NOW + HEARTBEAT_SEC * 1000;
    const next = await runMonitorTick(
      ctx,
      { ...state, segmentAt: Number.POSITIVE_INFINITY },
      { cctv: [], sensors: [] },
      later,
    );
    expect(events()).toEqual([{ type: "monitoring:heartbeat", deviceId: null }]);
    expect(next.heartbeatAt).toBe(later + HEARTBEAT_SEC * 1000);
  });

  test("records the completed window once and dispatches the Processor", async () => {
    const at = segmentWindow(NOW + 30_000).startMs + 50;
    const state = { ...initialMonitorState("f1", NOW), sensorAt: {} };
    const config: MonitorConfig = { cctv: [{ id: "cam", name: "Dock", stream }], sensors: [] };

    const next = await runMonitorTick(ctx, state, config, at);
    await runMonitorTick(ctx, state, config, at);

    expect(events().map((e) => e.type)).toEqual(["cctv:segment:stored"]);
    expect(created).toHaveLength(1);
    expect(created[0].params).toMatchObject({
      kind: "segment",
      deviceId: "cam",
      durationSec: 30,
      sample: { name: stream.name },
    });
    const [segment] = sqlite
      .query("SELECT asset_id AS assetId, started_at AS startedAt FROM video_segments")
      .all() as Array<{
      assetId: string;
      startedAt: number;
    }>;
    expect(segment.assetId).toStartWith(`samples/${stream.name}/chunks/`);
    expect(segment.startedAt).toBe(segmentWindow(at).startMs - 30_000);
    expect(next.segmentAt).toBe(segmentWindow(at).endMs);
  });

  test("a capture failure posts an event and retries at the next window", async () => {
    ctx.env.BUCKET = createTestBucket();
    const at = segmentWindow(NOW + 30_000).startMs + 50;
    const config: MonitorConfig = { cctv: [{ id: "cam", name: "Dock", stream }], sensors: [] };
    const next = await runMonitorTick(ctx, initialMonitorState("f1", NOW), config, at);

    expect(events().map((e) => e.type)).toEqual(["cctv:segment:error"]);
    expect(created).toHaveLength(0);
    expect(next.segmentAt).toBe(segmentWindow(at).endMs);
  });
});
