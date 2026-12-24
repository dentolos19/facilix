import { beforeEach, expect, mock, spyOn, test } from "bun:test";

import { addFacility, addRecording, ORIGIN, signUp } from "./helpers/auth";
import { createTestBucket, createTestD1 } from "./helpers/d1";

const database = createTestD1();
const { sqlite } = database;
const disconnected: string[] = [];
const cleared: string[] = [];
let cookie = "";
/** What the Observer answers, or nothing when it cannot. */
let monitoring: "running" | "stopped" | null = "stopped";

mock.module("cloudflare:workers", () => ({
  env: {
    DATABASE: database.d1,
    BUCKET: createTestBucket(),
    OBSERVER: {
      getByName: (id: string) => ({
        disconnectUser: async (userId: string) => disconnected.push(userId),
        deleteAllStorage: async () => cleared.push(id),
        getMonitoringStatus: async () => {
          if (!monitoring) throw new Error("The Observer is not available.");
          return monitoring;
        },
      }),
    },
  },
}));

// Runs a server function as the server does: its middleware around its validator and handler.
type Next = () => Promise<unknown>;
type Middleware = (args: { next: Next; serverFnMeta: { name: string } }) => Promise<unknown>;
mock.module("@tanstack/react-start/server", () => ({ getRequest: () => new Request(ORIGIN, { headers: { cookie } }) }));
mock.module("@tanstack/react-start", () => ({
  createMiddleware: () => ({ server: (run: Middleware) => run }),
  createServerFn: () => ({
    middleware: ([wrap]: [Middleware]) => ({
      validator: (validate: (data: unknown) => unknown) => ({
        handler:
          (handle: (args: { data: unknown }) => Promise<unknown>) =>
          ({ data }: { data?: unknown } = {}) =>
            wrap({ next: async () => handle({ data: validate(data) }), serverFnMeta: { name: "test" } }),
      }),
    }),
  }),
}));

for (const model of ["OBJECT", "VEHICLE"]) process.env[`VITE_ROBOFLOW_${model}_MODEL`] ??= "test";

const {
  createFacility,
  deleteFacility,
  duplicateFacility,
  getDevice,
  getDeviceStatuses,
  getFacilities,
  loadFacility,
  saveFacility,
} = await import("#/lib/functions/facility");
const { groupFacilityEvents, getAllFacilityEvents, getDeviceEvents, getFacilityEvents } =
  await import("#/lib/functions/events");
const { getDeviceDetections, getDeviceRecordings } = await import("#/lib/functions/recordings");
const { addFacilityMember, getFacilityMembers, removeFacilityMember } =
  await import("#/lib/functions/facility-members");
const { getFacilitySettings, saveFacilitySettings } = await import("#/lib/functions/facility-settings");
const { getFacilityFeed, saveFacilityFeedLayout } = await import("#/lib/functions/facility-feed");
const { getFacilityAnalytics } = await import("#/lib/functions/analytics");
const { getAccessibleFacilityProcesses, getFacilityProcesses } = await import("#/lib/functions/facility-processes");
const { getLatestSensorReading, getSensorHistory } = await import("#/lib/functions/sensors");
const { clearContainerLogs, getMonitoringStatus, startMonitoring, stopMonitoring } =
  await import("#/lib/functions/server");

const user = await signUp(database.d1, "user");
const stranger = await signUp(database.d1, "stranger");

const zone = { id: "our-zone", name: "Our zone", data: {}, notes: "" };
const device = {
  id: "our-device",
  zoneId: zone.id,
  name: "Our device",
  type: "Sensor" as const,
  status: "online",
  data: {},
  notes: "",
};
const input = () => ({
  facilityId: "ours",
  name: "Edited",
  canvasData: { version: 1 as const, items: [] },
  zones: [zone],
  devices: [device],
});

beforeEach(() => {
  cookie = user.cookie;
  monitoring = "stopped";
  sqlite.exec("DELETE FROM facilities; DELETE FROM assets;");
  const insertFacility = sqlite.prepare("INSERT INTO facilities VALUES (?, ?, ?, '{}', 0, 0)");
  insertFacility.run(
    "ours",
    "Our facility",
    JSON.stringify({ version: 1, items: [], analyticsFeedGrid: { version: 1, layouts: { lg: [] } } }),
  );
  insertFacility.run("theirs", "Their facility", JSON.stringify({ version: 1, items: [] }));
  const insertMember = sqlite.prepare("INSERT INTO facility_members VALUES (?, ?, 0)");
  insertMember.run("ours", user.id);
  insertMember.run("theirs", stranger.id);
  sqlite.exec(`
    INSERT INTO facility_zones VALUES ('our-zone', 'ours', 'Our zone', '{}', '', 0, 0), ('their-zone', 'theirs', 'Their zone', '{}', '', 0, 0);
    INSERT INTO facility_devices VALUES ('our-device', 'ours', 'our-zone', 'Our device', 'Sensor', 'online', '{}', '', 0, 0), ('their-device', 'theirs', 'their-zone', 'Their device', 'Sensor', 'online', '{}', '', 0, 0);
  `);
});

test("rejects foreign device IDs before modifying either facility", async () => {
  const request = input();
  request.devices = [{ ...device, id: "their-device" }];
  await expect(saveFacility({ data: request })).rejects.toThrow("another facility");
  expect(sqlite.query("SELECT name FROM facilities WHERE id = 'ours'").get()).toEqual({ name: "Our facility" });
  expect(sqlite.query("SELECT name FROM facility_devices WHERE id = 'their-device'").get()).toEqual({
    name: "Their device",
  });
  expect(sqlite.query("SELECT name FROM facility_devices WHERE id = 'our-device'").get()).toEqual({
    name: "Our device",
  });
});

test("new facilities receive their own item IDs and cannot link to a foreign zone", async () => {
  const created = await createFacility({
    data: {
      name: "New facility",
      initialItems: [
        {
          id: "their-device",
          type: "Sensor",
          x: 0,
          y: 0,
          width: 10,
          height: 10,
          zoneId: "their-zone",
          name: "Sensor",
          status: "online",
          notes: "",
          props: {},
        },
      ],
    },
  });
  const row = sqlite
    .query<{ id: string; zone_id: string | null }, [string]>(
      "SELECT id, zone_id FROM facility_devices WHERE facility_id = ?",
    )
    .get(created.id);
  expect(row?.id).not.toBe("their-device");
  expect(row?.zone_id).toBeNull();
  expect(sqlite.query("SELECT name FROM facility_devices WHERE id = 'their-device'").get()).toEqual({
    name: "Their device",
  });
});

test("rejects foreign zones and invalid links before any save", async () => {
  const request = input();
  request.zones = [{ ...zone, id: "their-zone" }];
  request.devices = [{ ...device, zoneId: "their-zone" }];
  await expect(saveFacility({ data: request })).rejects.toThrow("another facility");
  request.zones = [];
  await expect(saveFacility({ data: request })).rejects.toThrow("outside this layout");
  expect(sqlite.query("SELECT name FROM facility_zones WHERE id = 'their-zone'").get()).toEqual({ name: "Their zone" });
  expect(sqlite.query("SELECT name FROM facilities WHERE id = 'ours'").get()).toEqual({ name: "Our facility" });
});

test("checks large layouts without exceeding D1's parameter limit", async () => {
  const request = input();
  request.zones = Array.from({ length: 120 }, (_, index) => ({ ...zone, id: `zone-${index}` }));
  request.zones.push({ ...zone, id: "their-zone" });
  request.devices = [];
  await expect(saveFacility({ data: request })).rejects.toThrow("another facility");
  expect(sqlite.query("SELECT name FROM facilities WHERE id = 'ours'").get()).toEqual({ name: "Our facility" });
});

test("saves owned rows and retains feed settings", async () => {
  const request = input();
  request.devices = [{ ...device, name: "Updated" }];
  await saveFacility({ data: request });
  expect(sqlite.query("SELECT name FROM facility_devices WHERE id = 'our-device'").get()).toEqual({ name: "Updated" });
  const row = sqlite.query<{ data: string }, []>("SELECT data FROM facilities WHERE id = 'ours'").get();
  expect(row && JSON.parse(row.data).analyticsFeedGrid.layouts).toEqual({ lg: [] });
});

const item = (id: string) => ({
  id,
  type: "Sensor" as const,
  x: 0,
  y: 0,
  width: 10,
  height: 10,
  zoneId: null,
  name: id,
  status: "online",
  notes: "",
  props: {},
});
const devicesOf = (id: string) =>
  (sqlite.query("SELECT COUNT(*) AS n FROM facility_devices WHERE facility_id = ?").get(id) as { n: number }).n;

test("large facilities can be created, copied, and saved", async () => {
  const initialItems = Array.from({ length: 60 }, (_, index) => item(`item-${index}`));
  const created = await createFacility({ data: { name: "Large", initialItems } });
  expect(devicesOf(created.id)).toBe(60);
  const copy = await duplicateFacility({ data: { id: created.id } });
  expect(devicesOf(copy.id)).toBe(60);

  const request = input();
  request.zones = Array.from({ length: 30 }, (_, index) => ({ ...zone, id: `zone-${index}` }));
  request.devices = Array.from({ length: 60 }, (_, index) => ({
    ...device,
    id: `device-${index}`,
    zoneId: `zone-${index % 30}`,
  }));
  const saved = await saveFacility({ data: request });
  expect(saved.zones).toHaveLength(30);
  expect(saved.devices).toHaveLength(60);
  expect(saved.devices.find(({ id }) => id === "device-31")?.zoneId).toBe("zone-1");
});

test("a save that fails halfway changes nothing", async () => {
  const log = spyOn(console, "error").mockImplementation(() => {});
  const request = input();
  request.zones = [];
  request.devices = [
    { ...device, zoneId: null as unknown as string, name: "Renamed" },
    { ...device, id: "broken", zoneId: null as unknown as string, name: null as unknown as string },
  ];
  await expect(saveFacility({ data: request })).rejects.toThrow("Unable to complete the request.");
  expect(sqlite.query("SELECT name FROM facilities WHERE id = 'ours'").get()).toEqual({ name: "Our facility" });
  expect(sqlite.query("SELECT name FROM facility_devices WHERE id = 'our-device'").get()).toEqual({
    name: "Our device",
  });
  expect(sqlite.query("SELECT id FROM facility_zones WHERE id = 'our-zone'").get()).toEqual({ id: "our-zone" });
  log.mockRestore();
});

test("internal errors stay on the server", async () => {
  const log = spyOn(console, "error").mockImplementation(() => {});
  sqlite.exec("ALTER TABLE facility_zones RENAME TO moved");
  const error = await loadFacility({ data: { id: "ours" } }).then(
    () => undefined,
    (reason: Error) => reason,
  );
  sqlite.exec("ALTER TABLE moved RENAME TO facility_zones");
  expect(error?.message).toBe("Unable to complete the request. Please try again.");
  expect(error?.cause).toBeUndefined();
  expect(log.mock.calls.flat().join()).toContain("server_function_failed");
  log.mockRestore();
});

test("every facility function refuses users who are not members", async () => {
  const facilityId = "theirs";
  const deviceId = "their-device";
  const results = await Promise.allSettled([
    loadFacility({ data: { id: facilityId } }),
    saveFacility({ data: { ...input(), facilityId } }),
    duplicateFacility({ data: { id: facilityId } }),
    deleteFacility({ data: { id: facilityId } }),
    getDevice({ data: { id: deviceId } }),
    getFacilityEvents({ data: { facilityId } }),
    getAllFacilityEvents({ data: { facilityId } }),
    getDeviceEvents({ data: { facilityId, deviceId } }),
    getDeviceRecordings({ data: { facilityId, deviceId } }),
    getDeviceDetections({ data: { facilityId, deviceId } }),
    getLatestSensorReading({ data: { facilityId, deviceId } }),
    getSensorHistory({ data: { facilityId, deviceId } }),
    getDeviceStatuses({ data: { facilityId } }),
    getFacilityMembers({ data: { facilityId } }),
    addFacilityMember({ data: { facilityId, email: "user@example.test" } }),
    removeFacilityMember({ data: { facilityId, userId: stranger.id } }),
    getFacilitySettings({ data: { facilityId } }),
    saveFacilitySettings({ data: { facilityId, settings: { globalEvents: { enabledLogTypes: [] } } } }),
    getFacilityFeed({ data: { facilityId } }),
    saveFacilityFeedLayout({ data: { facilityId, layouts: {} } }),
    getFacilityAnalytics({ data: { facilityId } }),
    getFacilityProcesses({ data: { facilityId } }),
    getMonitoringStatus({ data: { facilityId } }),
    startMonitoring({ data: { facilityId } }),
    stopMonitoring({ data: { facilityId } }),
    clearContainerLogs({ data: { facilityId } }),
  ]);
  for (const result of results) {
    expect(result.status === "rejected" && result.reason.message).toBe("You do not have access to this facility.");
  }

  expect((await getFacilities({ data: { includeAll: true } })).map(({ id }) => id)).toEqual(["ours"]);
  expect(await getAccessibleFacilityProcesses({ data: { facilityId } })).toEqual([]);

  cookie = "";
  await expect(loadFacility({ data: { id: "ours" } })).rejects.toThrow("Sign in to continue.");
});

test("recordings of another facility's camera do not show through your own", async () => {
  addFacility(database, "watched", stranger.id);
  addRecording(database, "watched", "private-video");
  const deviceId = "watched-camera";
  expect(await getDeviceRecordings({ data: { facilityId: "ours", deviceId } })).toEqual([]);
  cookie = stranger.cookie;
  expect(await getDeviceRecordings({ data: { facilityId: "watched", deviceId } })).toHaveLength(1);
});

test("events keep loading past a hundred", async () => {
  const insert = sqlite.prepare(
    "INSERT INTO facility_events (id, facility_id, severity, type, message, data, created_at, updated_at) VALUES (?, 'ours', 'error', 't', 'm', '{}', ?, 0)",
  );
  for (let index = 0; index < 150; index++) insert.run(`event-${index}`, index);
  expect(await getFacilityEvents({ data: { facilityId: "ours" } })).toHaveLength(150);
  expect(await getAllFacilityEvents({ data: { facilityId: "ours" } })).toHaveLength(150);
});

test("unusable limits fall back, and an unusable date is refused", async () => {
  const facilityId = "ours";
  for (const limit of [Number.NaN, -5, 1e9, "x" as unknown as number]) {
    expect(await getAllFacilityEvents({ data: { facilityId, limit } })).toEqual([]);
    expect(await getFacilityProcesses({ data: { facilityId, limit } })).toEqual([]);
    expect(await getDeviceRecordings({ data: { deviceId: "our-device", facilityId, limit } })).toEqual([]);
  }
  const before = "not a date";
  await expect(getFacilityEvents({ data: { before, facilityId } })).rejects.toThrow("The date is not valid.");
  await expect(getFacilityProcesses({ data: { before, facilityId } })).rejects.toThrow("The date is not valid.");
});

test("analytics count every event and list what needs attention, whatever came after it", async () => {
  monitoring = "running";
  const facilityId = "ours";
  const now = Date.now();
  const insert = sqlite.prepare(
    "INSERT INTO facility_events (id, facility_id, device_id, severity, type, message, data, created_at, updated_at) VALUES (?, 'ours', 'our-device', ?, ?, 'm', '{}', ?, 0)",
  );
  sqlite.transaction(() => {
    insert.run("urgent", "error", "sensor:error", now - 60_000);
    for (let index = 0; index < 1200; index++) insert.run(`info-${index}`, "info", "monitoring:started", now - index);
  })();
  sqlite
    .query(
      "INSERT INTO facility_devices (id, facility_id, name, type, status, data, created_at, updated_at) VALUES ('our-signal', 'ours', 'Signal', 'Signal', 'online', '{}', 0, 0)",
    )
    .run();

  const analytics = await getFacilityAnalytics({ data: { facilityId } });
  expect(analytics.totalEventsInRange).toBe(1201);
  expect(analytics.priorityAlerts.map(({ id }) => id)).toEqual(["urgent"]);
  expect(analytics.eventBuckets.reduce((total, { error, info }) => total + error + info, 0)).toBe(1201);
  // The sensor failed after its last reading, and the signal is only drawn on the map.
  expect(analytics.overallStatus).toBe("critical");
  expect(analytics.monitoredDevices).toBe(1);
  expect(analytics.insights.map(({ id }) => id)).not.toContain("silent-devices");
  expect(await getDeviceStatuses({ data: { facilityId } })).toEqual({ "our-device": "error", "our-signal": "unknown" });
  expect((await getDevice({ data: { id: "our-device" } })).status).toBe("error");
});

test("a facility that nothing monitors is never judged by what it last reported", async () => {
  const facilityId = "ours";
  const now = Date.now();
  sqlite.exec(`
    INSERT INTO facility_devices (id, facility_id, name, type, status, data, created_at, updated_at) VALUES
      ('our-camera', 'ours', 'Camera', 'CCTV', 'online', '{"simulationStream":"lobby-reception"}', 0, 0),
      ('our-blank', 'ours', 'Blank', 'CCTV', 'online', '{}', 0, 0);
    INSERT INTO sensor_readings (id, facility_id, device_id, sensor_type, value, unit, timestamp, created_at)
      VALUES ('latest', 'ours', 'our-device', 't', 5, 'C', ${now}, 0);
  `);
  const read = async () => {
    const { healthScore, insights, onlineDevices, overallStatus } = await getFacilityAnalytics({
      data: { facilityId },
    });
    return { healthScore, insights: insights.map(({ id }) => id), onlineDevices, overallStatus };
  };

  expect(await read()).toEqual({
    healthScore: null,
    insights: ["offline-devices", "unmonitored-devices"],
    onlineDevices: 0,
    overallStatus: "unmonitored",
  });
  const unmonitored = { "our-blank": "offline", "our-camera": "unmonitored", "our-device": "unmonitored" } as const;
  expect(await getDeviceStatuses({ data: { facilityId } })).toEqual(unmonitored);
  expect((await loadFacility({ data: { id: facilityId } })).deviceStatuses).toEqual(unmonitored);
  expect((await getDevice({ data: { id: "our-camera" } })).status).toBe("unmonitored");
  const feed = await getFacilityFeed({ data: { facilityId } });
  expect(feed.sensorDevices.map(({ status }) => status)).toEqual(["unmonitored"]);

  monitoring = null;
  expect(await read()).toMatchObject({ healthScore: null, onlineDevices: 0, overallStatus: "unknown" });

  monitoring = "running";
  sqlite.exec("DELETE FROM facility_devices WHERE id = 'our-blank'");
  expect(await read()).toEqual({
    healthScore: 100,
    insights: ["all-good"],
    onlineDevices: 2,
    overallStatus: "normal",
  });
});

test("a sensor that keeps failing takes one place among the alerts", async () => {
  const now = Date.now();
  const insert = sqlite.prepare(
    "INSERT INTO facility_events (id, facility_id, device_id, severity, type, message, data, created_at, updated_at) VALUES (?, 'ours', 'our-device', 'error', ?, 'm', '{}', ?, 0)",
  );
  insert.run("intruder", "cctv:detection:alert", now - 3_600_000);
  for (let index = 0; index < 40; index++) insert.run(`failure-${index}`, "sensor:error", now - index * 30_000);

  const { priorityAlerts } = await getFacilityAnalytics({ data: { facilityId: "ours" } });
  expect(priorityAlerts.map(({ id }) => id)).toEqual(["failure-0", "intruder"]);
});

test("a sensor's history has its highest reading for each step", async () => {
  const insert = sqlite.prepare(
    "INSERT INTO sensor_readings (id, facility_id, device_id, sensor_type, value, unit, timestamp, created_at) VALUES (?, 'ours', 'our-device', 't', ?, 'C', ?, 0)",
  );
  const step = 15 * 60_000;
  const start = Math.floor(Date.now() / step) * step - 4 * step;
  insert.run("low", 1, start + 1000);
  insert.run("high", 5, start + 2000);
  insert.run("next", 2, start + step);
  insert.run("old", 9, start - 48 * 3_600_000);
  expect(await getSensorHistory({ data: { deviceId: "our-device", facilityId: "ours" } })).toEqual([
    { time: start, value: 5 },
    { time: start + step, value: 2 },
  ]);
});

test("a sensor that keeps failing is one incident", () => {
  const event = (id: string, minutes: number, type = "sensor:error", deviceId = "our-device") => {
    const createdAt = new Date(Date.UTC(2026, 0, 1, 12) - minutes * 60_000);
    const row = { createdAt, data: {}, deviceId, id, message: "m", severity: "error", type };
    return {
      ...row,
      attachments: [],
      firstSeen: createdAt,
      lastSeen: createdAt,
      occurrenceCount: 1,
      occurrences: [row],
    };
  };
  const events = [
    event("a", 0),
    event("b", 1),
    event("c", 1, "sensor:error", "other"),
    event("d", 2),
    event("e", 2, "x"),
  ];
  const grouped = groupFacilityEvents(events as unknown as Parameters<typeof groupFacilityEvents>[0]);
  expect(grouped.map(({ deviceId, occurrenceCount }) => [deviceId, occurrenceCount])).toEqual([
    ["our-device", 3],
    ["other", 1],
    ["our-device", 1],
  ]);
});

test("names have a limit that never blocks saving an older, longer one", async () => {
  const name = "n".repeat(150);
  await expect(createFacility({ data: { name } })).rejects.toThrow("up to 100 characters");
  await saveFacility({ data: { ...input(), name } });
  expect((await loadFacility({ data: { id: "ours" } })).name).toHaveLength(100);
  const copy = await duplicateFacility({ data: { id: "ours" } });
  expect(copy.name).toHaveLength(100);
  expect(copy.name).toEndWith(" (Copy)");
});

test("the feed layout keeps only grid positions", async () => {
  const facilityId = "ours";
  const save = (layouts: unknown) =>
    saveFacilityFeedLayout({ data: { facilityId, layouts: layouts as Record<string, never[]> } });
  const position = { h: 1, i: "our-device", w: 1, x: 0, y: 0 };
  await save({ huge: [position], lg: [{ ...position, extra: "x".repeat(1000) }] });
  expect((await getFacilityFeed({ data: { facilityId } })).feedLayout).toEqual({ lg: [position] });
  for (const layouts of [null, { lg: "x" }, { lg: [{ ...position, x: -1 }] }, { lg: Array(1001).fill(position) }]) {
    await expect(save(layouts)).rejects.toThrow("The feed layout is not valid.");
  }
});

test("the feed shows each sensor's latest reading and keeps the layout when it saves its grid", async () => {
  const insert = sqlite.prepare(
    "INSERT INTO sensor_readings (id, facility_id, device_id, sensor_type, value, unit, timestamp, created_at) VALUES (?, 'ours', 'our-device', 't', ?, 'C', ?, 0)",
  );
  insert.run("r1", 1, 100);
  insert.run("r3", 3, 300);
  insert.run("r2", 2, 200);
  const grid = { lg: [{ i: "our-device", x: 0, y: 0, w: 1, h: 1 }] };
  await saveFacilityFeedLayout({ data: { facilityId: "ours", layouts: grid } });
  const feed = await getFacilityFeed({ data: { facilityId: "ours" } });
  expect(feed.sensorDevices[0].value).toBe(3);
  expect(feed.sensorDevices[0].timestamp).toBe(new Date(300).toISOString());
  expect(feed.feedLayout).toEqual(grid);
  expect((await loadFacility({ data: { id: "ours" } })).canvasData).toMatchObject({ version: 1, items: [] });
});

test("members are added once, and removing one closes their live feed", async () => {
  const add = (email: string) => addFacilityMember({ data: { facilityId: "ours", email } });
  await expect(add("nobody@example.test")).rejects.toThrow("No account uses that email address.");
  await add(" Stranger@Example.test ");
  await expect(add("stranger@example.test")).rejects.toThrow("already a member");
  await removeFacilityMember({ data: { facilityId: "ours", userId: stranger.id } });
  expect(disconnected).toEqual([stranger.id]);
  expect(await getFacilityMembers({ data: { facilityId: "ours" } })).toHaveLength(1);
  await expect(removeFacilityMember({ data: { facilityId: "ours", userId: user.id } })).rejects.toThrow(
    "at least one member",
  );
  expect(await getFacilityMembers({ data: { facilityId: "ours" } })).toHaveLength(1);
});

test("deleting a facility stops its monitoring and removes its rows", async () => {
  addRecording(database, "ours", "our-video", "our-device");
  await deleteFacility({ data: { id: "ours" } });
  expect(cleared).toEqual(["ours"]);
  expect(sqlite.query("SELECT id FROM facilities").all()).toEqual([{ id: "theirs" }]);
  expect(sqlite.query("SELECT id FROM assets").all()).toEqual([]);
});
