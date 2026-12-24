import { describe, expect, test } from "bun:test";

import { countForLabels, describeAlertRule, evaluateCountThreshold } from "#/lib/monitoring/alert-rules";
import { deviceProperties } from "#/lib/monitoring/device-properties";
import { deriveDeviceStatus, type DeviceStatus } from "#/lib/monitoring/device-status";
import { HOUR_MS, toEventSeries } from "#/lib/monitoring/event-buckets";
import { eventDataRows } from "#/lib/monitoring/event-data";
import { logTypeLabel } from "#/lib/monitoring/event-types";
import { assessHealth, isMonitored } from "#/lib/monitoring/health";
import { groupIncidents } from "#/lib/monitoring/incidents";
import { PROCESS_STEPS, processStepLabel, processStepState } from "#/lib/monitoring/process-steps";
import { HISTORY_STEP_MS, withGaps } from "#/lib/monitoring/sensor-history";
import { isAboveThreshold } from "#/lib/monitoring/thresholds";

const NOW = new Date(Date.UTC(2026, 11, 20, 10, 30));
const minutesAgo = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);

describe("device status", () => {
  const sensor = { data: { pollInterval: 30, threshold: 8 }, id: "s", status: "online", type: "Sensor" };
  const reading = (value: number, minutes = 1, status = "ok") => ({
    reading: { status, timestamp: minutesAgo(minutes), value },
  });

  test("follows what a sensor last reported, whatever the editor saved", () => {
    expect(deriveDeviceStatus(sensor, reading(5), "running", NOW)).toBe("online");
    expect(deriveDeviceStatus(sensor, reading(9), "running", NOW)).toBe("alert");
    expect(deriveDeviceStatus(sensor, reading(5, 1, "degraded"), "running", NOW)).toBe("degraded");
    expect(deriveDeviceStatus(sensor, reading(5, 1, "offline"), "running", NOW)).toBe("offline");
  });

  test("a sensor that went quiet or never reported is unknown", () => {
    expect(deriveDeviceStatus(sensor, reading(5, 10), "running", NOW)).toBe("unknown");
    expect(deriveDeviceStatus(sensor, undefined, "running", NOW)).toBe("unknown");
    const slow = { ...sensor, data: { pollInterval: 3600 } };
    expect(deriveDeviceStatus(slow, reading(5, 100), "running", NOW)).toBe("online");
  });

  test("a failure counts until the sensor answers again", () => {
    expect(deriveDeviceStatus(sensor, { ...reading(5, 3), errorAt: minutesAgo(1) }, "running", NOW)).toBe("error");
    expect(deriveDeviceStatus(sensor, { ...reading(5, 1), errorAt: minutesAgo(3) }, "running", NOW)).toBe("online");
    expect(deriveDeviceStatus(sensor, { errorAt: minutesAgo(1) }, "running", NOW)).toBe("error");
  });

  test("a camera without a feed is offline, and a signal reports nothing", () => {
    const camera = { data: {}, id: "c", status: "online", type: "CCTV" };
    expect(deriveDeviceStatus(camera, undefined, "running", NOW)).toBe("offline");
    expect(
      deriveDeviceStatus({ ...camera, data: { simulationStream: "lobby-reception" } }, undefined, "running", NOW),
    ).toBe("online");
    expect(deriveDeviceStatus({ ...camera, type: "Signal" }, undefined, "running", NOW)).toBe("unknown");
    expect(["CCTV", "Sensor", "Signal", "Zone"].filter(isMonitored)).toEqual(["CCTV", "Sensor"]);
  });

  test("nothing is known about a device while monitoring is off, except that it has no feed", () => {
    const camera = { data: { simulationStream: "lobby-reception" }, id: "c", status: "online", type: "CCTV" };
    for (const device of [sensor, camera]) {
      expect(deriveDeviceStatus(device, reading(5), "stopped", NOW)).toBe("unmonitored");
      expect(deriveDeviceStatus(device, reading(5), "error", NOW)).toBe("unknown");
    }
    expect(deriveDeviceStatus({ ...camera, data: {} }, undefined, "stopped", NOW)).toBe("offline");
    expect(deriveDeviceStatus({ ...camera, type: "Signal" }, undefined, "stopped", NOW)).toBe("unknown");
  });

  test("a threshold of zero or nothing is off", () => {
    expect(isAboveThreshold(9, 8)).toBe(true);
    expect(isAboveThreshold(8, 8)).toBe(false);
    for (const threshold of [0, -1, "", undefined, null, "x"]) expect(isAboveThreshold(9, threshold)).toBe(false);
  });
});

describe("facility health", () => {
  const assess = (statuses: DeviceStatus[], events: number) => assessHealth(statuses, events, "running");

  test("is not judged while nothing monitors the facility", () => {
    const unmonitored = { healthScore: null, overallStatus: "unmonitored" } as const;
    expect(assessHealth(["online"], 0, "stopped")).toEqual(unmonitored);
    expect(assessHealth(["error"], 9, "stopped")).toEqual(unmonitored);
    expect(assessHealth(["online"], 0, "error")).toEqual({ healthScore: null, overallStatus: "unknown" });
  });

  test("knows nothing while no device reports", () => {
    expect(assess([], 0)).toEqual({ healthScore: null, overallStatus: "unknown" });
    expect(assess(["unknown"], 0)).toEqual({ healthScore: null, overallStatus: "unknown" });
  });

  test("one failing device is not averaged away by many working ones", () => {
    const working = Array.from({ length: 50 }, () => "online" as const);
    expect(assess(working, 0)).toEqual({ healthScore: 100, overallStatus: "normal" });
    expect(assess([...working, "error"], 0)).toEqual({ healthScore: 80, overallStatus: "critical" });
    expect(assess([...working, "offline"], 0).overallStatus).toBe("attention");
    expect(assess(working, 1)).toEqual({ healthScore: 98, overallStatus: "attention" });
    expect(assess(["online"], 500).healthScore).toBe(80);
  });
});

describe("charts", () => {
  test("event counts fill the whole range with zeros between", () => {
    const hour = Math.floor(NOW.getTime() / HOUR_MS) * HOUR_MS;
    const counts = { error: 1, info: 2, warn: 3 };
    const day = toEventSeries([{ ...counts, time: hour - 2 * HOUR_MS }], "24h", NOW);
    expect(day).toHaveLength(24);
    expect(day.filter((point) => point.error + point.info + point.warn > 0)).toEqual([
      { ...counts, time: hour - 2 * HOUR_MS },
    ]);

    // Two hours of one day become one point, and nothing is lost at the edge of the range.
    const month = toEventSeries(
      [hour, hour - HOUR_MS, hour - 40 * 24 * HOUR_MS].map((time) => ({ ...counts, time })),
      "30d",
      NOW,
    );
    expect(month).toHaveLength(30);
    expect(month.reduce((total, point) => total + point.info, 0)).toBe(6);
    expect(new Date(month[0].time).getHours()).toBe(0);
    expect(toEventSeries([], "7d", NOW)).toHaveLength(7);
  });

  test("a long silence becomes a gap in a sensor's line", () => {
    const point = (step: number) => ({ time: step * HISTORY_STEP_MS, value: step });
    expect(withGaps([point(0), point(1), point(5)])).toEqual([point(0), point(1), point(5)]);
    expect(withGaps([point(0), point(9)])).toEqual([point(0), { time: HISTORY_STEP_MS, value: null }, point(9)]);
  });
});

describe("workflow steps", () => {
  const states = (status: Parameters<typeof processStepState>[0]["status"], step: string | null) =>
    PROCESS_STEPS.map((_, index) => processStepState({ status, step }, index));

  test("show how far a recording got", () => {
    expect(states("queued", null)).toEqual(Array(6).fill("pending"));
    expect(states("running", "detect-people-0")).toEqual([
      "complete",
      "complete",
      "complete",
      "active",
      "pending",
      "pending",
    ]);
    expect(states("errored", "analyze-segment")[4]).toBe("failed");
    expect(states("complete", null)).toEqual(Array(6).fill("complete"));
    expect(processStepLabel("detect-0")).toBe("Detect People, Vehicles, and Objects");
    expect(processStepLabel(null)).toBe("Waiting to Start");
  });
});

describe("incidents", () => {
  test("a sensor that keeps failing is one incident", () => {
    const event = (id: string, minutes: number, type = "sensor:error", deviceId = "our-device") => ({
      attachments: [],
      createdAt: new Date(Date.UTC(2026, 0, 1, 12) - minutes * 60_000),
      data: {},
      deviceId,
      deviceName: "Sensor",
      deviceType: "Sensor",
      facilityId: "ours",
      id,
      message: "m",
      severity: "error" as const,
      type,
      updatedAt: new Date(0),
    });
    const incidents = groupIncidents([
      event("a", 0),
      event("b", 1),
      event("c", 1, "sensor:error", "other"),
      event("d", 2),
      event("e", 2, "x"),
      event("f", 13),
    ]);
    expect(incidents.map(({ deviceId, id, occurrences }) => [deviceId, id, occurrences.length])).toEqual([
      ["our-device", "d", 3],
      ["other", "c", 1],
      ["our-device", "e", 1],
      ["our-device", "f", 1],
    ]);
  });
});

describe("alert rules", () => {
  const detections = [
    { frameIndex: 0, trackId: "a" },
    { frameIndex: 0, trackId: "b" },
    { frameIndex: 1, trackId: "a" },
  ];
  const rule = { enabled: true, kind: "count-threshold", operator: "gte", severity: "warn", threshold: 3 } as const;

  test("count objects the way the rule says", () => {
    const evaluate = (thresholdMode: "max-per-frame" | "total-detections" | "unique-tracks", threshold = 3) =>
      evaluateCountThreshold(detections, { ...rule, threshold, thresholdMode });
    expect(evaluate("max-per-frame")).toEqual({ count: 2, exceeded: false });
    expect(evaluate("total-detections")).toEqual({ count: 3, exceeded: true });
    expect(evaluate("unique-tracks", 2)).toEqual({ count: 2, exceeded: true });
  });

  test("count only their own labels, or everything without labels", () => {
    expect(countForLabels({ person: 2, truck: 1 }, ["Truck"])).toBe(1);
    expect(countForLabels({ person: 2, truck: 1 })).toBe(3);
  });
});

describe("plain descriptions", () => {
  test("an alert rule reads as a sentence", () => {
    const rule = {
      kind: "count-threshold",
      operator: "gte",
      severity: "warn",
      thresholdMode: "max-per-frame",
    } as const;
    expect(describeAlertRule({ ...rule, threshold: 2 } as Parameters<typeof describeAlertRule>[0])).toBe(
      "At least 2 objects in one frame",
    );
    expect(describeAlertRule({ ...rule, threshold: 1 } as Parameters<typeof describeAlertRule>[0])).toBe(
      "At least 1 object in one frame",
    );
  });

  test("a device lists its setup without empty rows", () => {
    const rows = deviceProperties("Sensor", {
      pollInterval: 90,
      sensorDataSource: "http-pull",
      sensorType: "air_quality",
      threshold: 0,
    });
    expect(Object.fromEntries(rows.map(({ label, value }) => [label, value]))).toEqual({
      Address: "Not set up",
      "Alert Above": "Off",
      Checked: "Every 1 min 30 sec",
      Measures: "Air Quality",
      Source: "HTTP Pull",
    });
    expect(deviceProperties("CCTV", {})[0].value).toBe("Not set up");
  });

  test("event data shows units and leaves out what is empty", () => {
    const rows = eventDataRows({
      batteryPct: 61.6,
      deviceName: "Cold Room",
      findings: [],
      note: null,
      sizeBytes: 2048,
      threshold: 8,
      unit: "°C",
      value: 9.25,
    });
    expect(rows.map(({ label, value }) => [label, value])).toEqual([
      ["Battery", "62%"],
      ["Device Name", "Cold Room"],
      ["Size", "2.0 KB"],
      ["Threshold", "8°C"],
      ["Reading", "9.25°C"],
    ]);
  });

  test("every log type has a name", () => {
    expect(logTypeLabel("sensor:alert")).toBe("Sensor Alert");
    expect(logTypeLabel("sensor:error")).toBe("Sensor Failed");
    expect(logTypeLabel("custom:new_thing")).toBe("Custom New Thing");
  });
});
