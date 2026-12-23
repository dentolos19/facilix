import { describe, expect, test } from "bun:test";

import { describeAlertRule } from "#/lib/monitoring/alert-rules";
import { deviceProperties } from "#/lib/monitoring/device-properties";
import { deriveDeviceStatus } from "#/lib/monitoring/device-status";
import { HOUR_MS, toEventSeries } from "#/lib/monitoring/event-buckets";
import { eventDataRows } from "#/lib/monitoring/event-data";
import { assessHealth, isMonitored } from "#/lib/monitoring/health";
import { logTypeLabel } from "#/lib/monitoring/logs";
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
    expect(deriveDeviceStatus(sensor, reading(5), NOW)).toBe("online");
    expect(deriveDeviceStatus(sensor, reading(9), NOW)).toBe("alert");
    expect(deriveDeviceStatus(sensor, reading(5, 1, "degraded"), NOW)).toBe("degraded");
    expect(deriveDeviceStatus(sensor, reading(5, 1, "offline"), NOW)).toBe("offline");
  });

  test("a sensor that went quiet or never reported is unknown", () => {
    expect(deriveDeviceStatus(sensor, reading(5, 10), NOW)).toBe("unknown");
    expect(deriveDeviceStatus(sensor, undefined, NOW)).toBe("unknown");
    const slow = { ...sensor, data: { pollInterval: 3600 } };
    expect(deriveDeviceStatus(slow, reading(5, 100), NOW)).toBe("online");
  });

  test("a failure counts until the sensor answers again", () => {
    expect(deriveDeviceStatus(sensor, { ...reading(5, 3), errorAt: minutesAgo(1) }, NOW)).toBe("error");
    expect(deriveDeviceStatus(sensor, { ...reading(5, 1), errorAt: minutesAgo(3) }, NOW)).toBe("online");
    expect(deriveDeviceStatus(sensor, { errorAt: minutesAgo(1) }, NOW)).toBe("error");
  });

  test("a camera without a feed is offline, and a signal reports nothing", () => {
    const camera = { data: {}, id: "c", status: "online", type: "CCTV" };
    expect(deriveDeviceStatus(camera, undefined, NOW)).toBe("offline");
    expect(deriveDeviceStatus({ ...camera, data: { simulationStream: "lobby-reception" } }, undefined, NOW)).toBe(
      "online",
    );
    expect(deriveDeviceStatus({ ...camera, type: "Signal" }, undefined, NOW)).toBe("unknown");
    expect(["CCTV", "Sensor", "Signal", "Zone"].filter(isMonitored)).toEqual(["CCTV", "Sensor"]);
  });

  test("a threshold of zero or nothing is off", () => {
    expect(isAboveThreshold(9, 8)).toBe(true);
    expect(isAboveThreshold(8, 8)).toBe(false);
    for (const threshold of [0, -1, "", undefined, null, "x"]) expect(isAboveThreshold(9, threshold)).toBe(false);
  });
});

describe("facility health", () => {
  test("knows nothing while no device reports", () => {
    expect(assessHealth([], 0)).toEqual({ healthScore: null, overallStatus: "unknown" });
    expect(assessHealth(["unknown"], 0)).toEqual({ healthScore: null, overallStatus: "unknown" });
  });

  test("one failing device is not averaged away by many working ones", () => {
    const working = Array.from({ length: 50 }, () => "online" as const);
    expect(assessHealth(working, 0)).toEqual({ healthScore: 100, overallStatus: "normal" });
    expect(assessHealth([...working, "error"], 0)).toEqual({ healthScore: 80, overallStatus: "critical" });
    expect(assessHealth([...working, "offline"], 0).overallStatus).toBe("attention");
    expect(assessHealth(working, 1)).toEqual({ healthScore: 98, overallStatus: "attention" });
    expect(assessHealth(["online"], 500).healthScore).toBe(80);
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
