import { describe, expect, test } from "bun:test";

import { listSimulationSensors, readSimulationSensor, SENSOR_TICK_SEC } from "../src/lib/simulation/sensors";

const START = Date.UTC(2026, 11, 20);
const HOUR_MS = 3_600_000;

describe("simulated sensors", () => {
  test("lists the ten simulated devices", () => {
    const devices = listSimulationSensors();
    expect(devices).toHaveLength(10);
    expect(new Set(devices.map((device) => device.deviceId)).size).toBe(10);
  });

  test("readings are a pure function of the device and time", () => {
    for (const device of listSimulationSensors()) {
      const at = new Date(START + 12_345_678);
      expect(readSimulationSensor(device.deviceId, at)).toEqual(readSimulationSensor(device.deviceId, at));
      // Readings within one tick are identical.
      const tickStart = Math.floor(at.getTime() / (SENSOR_TICK_SEC * 1000)) * SENSOR_TICK_SEC * 1000;
      expect(readSimulationSensor(device.deviceId, new Date(tickStart))?.value).toBe(
        readSimulationSensor(device.deviceId, new Date(tickStart + SENSOR_TICK_SEC * 1000 - 1))?.value,
      );
    }
  });

  test("readings stay within each device's range for a simulated week", () => {
    for (const device of listSimulationSensors()) {
      for (let t = START; t < START + 7 * 24 * HOUR_MS; t += 7 * 60_000) {
        const reading = readSimulationSensor(device.deviceId, new Date(t));
        expect(reading).not.toBeNull();
        if (!reading) continue;
        expect(Number.isFinite(reading.value)).toBe(true);
        expect(reading.value).toBeGreaterThanOrEqual(device.measurementRange.min);
        expect(reading.value).toBeLessThanOrEqual(device.measurementRange.max);
        expect(reading.batteryPct).toBeGreaterThanOrEqual(0);
        expect(reading.batteryPct).toBeLessThanOrEqual(100);
        expect(reading.signalRssiDbm).toBeGreaterThanOrEqual(-70);
        expect(reading.signalRssiDbm).toBeLessThanOrEqual(-50);
        expect(["ok", "degraded", "offline"]).toContain(reading.status);
      }
    }
  });

  test("looks devices up by id or sensor type and rejects unknown ones", () => {
    const [first] = listSimulationSensors();
    const at = new Date(START);
    expect(readSimulationSensor(first.sensorType, at)?.value).toBe(readSimulationSensor(first.deviceId, at)?.value);
    expect(readSimulationSensor("sensor-unknown-999", at)).toBeNull();
  });
});
