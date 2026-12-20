/**
 * Simulated sensors.
 *
 * Every reading is a pure function of the device and the time, so the browser, the monitoring scheduler, and tests
 * all see the same value for the same moment without any stored state. Values move along smooth noise between
 * random knots, binary sensors hold a state for a block of ticks, and the battery drains on a weekly cycle.
 */

export type SimulationSensorStatus = "ok" | "degraded" | "offline" | "error";

export interface SimulationSensorDevice {
  deviceId: string;
  sensorType: string;
  label: string;
  status: SimulationSensorStatus;
  enabled: boolean;
  batteryPct: number;
  signalRssiDbm: number;
  intervalSeconds: number;
  measurementRange: { min: number; max: number; unit: string };
}

export interface SimulationReading {
  deviceId: string;
  sensorType: string;
  timestamp: Date;
  sequence: number;
  status: SimulationSensorStatus;
  batteryPct: number;
  signalRssiDbm: number;
  value: number;
  unit: string;
  secondaryValue: number | null;
  secondaryUnit: string | null;
}

interface SensorDefinition {
  deviceId: string;
  sensorType: string;
  label: string;
  min: number;
  max: number;
  unit: string;
  decimals: number;
  /** Share of ticks a binary sensor reports 1, such as motion detected or a door open. */
  activeShare?: number;
  secondary?: { min: number; max: number; unit: string };
}

/** Seconds between two simulated readings. */
export const SENSOR_TICK_SEC = 5;

/** Ticks between two random knots of the smooth noise, so values turn about once a minute. */
const KNOT_TICKS = 12;

/** Ticks a binary sensor holds its state. */
const BINARY_BLOCK_TICKS = 6;

/** Length of a battery's drain cycle, from full down to 10%. */
const BATTERY_CYCLE_MS = 7 * 24 * 60 * 60 * 1000;

const DEFINITIONS: SensorDefinition[] = [
  {
    deviceId: "sensor-temp-001",
    sensorType: "temperature",
    label: "Temperature Sensor",
    min: 18,
    max: 30,
    unit: "°C",
    decimals: 1,
  },
  {
    deviceId: "sensor-humidity-001",
    sensorType: "humidity",
    label: "Humidity Sensor",
    min: 30,
    max: 70,
    unit: "%RH",
    decimals: 1,
  },
  {
    deviceId: "sensor-pressure-001",
    sensorType: "pressure",
    label: "Pressure Sensor",
    min: 980,
    max: 1040,
    unit: "hPa",
    decimals: 1,
  },
  {
    deviceId: "sensor-light-001",
    sensorType: "light",
    label: "Light Sensor",
    min: 0,
    max: 1200,
    unit: "lux",
    decimals: 0,
  },
  {
    deviceId: "sensor-motion-001",
    sensorType: "motion",
    label: "Motion Sensor",
    min: 0,
    max: 1,
    unit: "detected",
    decimals: 0,
    activeShare: 0.5,
    secondary: { min: 0, max: 15, unit: "people" },
  },
  {
    deviceId: "sensor-air-001",
    sensorType: "air_quality",
    label: "Air Quality Sensor",
    min: 350,
    max: 1200,
    unit: "ppm",
    decimals: 0,
    secondary: { min: 0, max: 500, unit: "ppb" },
  },
  {
    deviceId: "sensor-leak-001",
    sensorType: "leak",
    label: "Leak Sensor",
    min: 0,
    max: 1,
    unit: "leak",
    decimals: 0,
    activeShare: 0.1,
  },
  {
    deviceId: "sensor-vibration-001",
    sensorType: "vibration",
    label: "Vibration Sensor",
    min: 0,
    max: 25,
    unit: "mm/s",
    decimals: 2,
  },
  {
    deviceId: "sensor-door-001",
    sensorType: "door_contact",
    label: "Door Contact Sensor",
    min: 0,
    max: 1,
    unit: "open",
    decimals: 0,
    activeShare: 0.3,
  },
  {
    deviceId: "sensor-battery-001",
    sensorType: "battery",
    label: "Battery Sensor",
    min: 0,
    max: 100,
    unit: "%",
    decimals: 1,
  },
];

/** Hashes the parts into a uniform number in [0, 1), with FNV-1a and a final avalanche. */
export function hashUnit(...parts: (string | number)[]): number {
  let hash = 0x811c9dc5;
  for (const char of parts.join(":")) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 0x01000193);
  }
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x7feb352d);
  hash ^= hash >>> 15;
  hash = Math.imul(hash, 0x846ca68b);
  hash ^= hash >>> 16;
  return (hash >>> 0) / 0x1_0000_0000;
}

/** Smooth noise in [0, 1): cosine interpolation between random knots, keyed by the device and a channel. */
function smoothNoise(deviceId: string, channel: string, tick: number): number {
  const knot = Math.floor(tick / KNOT_TICKS);
  const progress = (tick - knot * KNOT_TICKS) / KNOT_TICKS;
  const from = hashUnit(deviceId, channel, knot);
  const to = hashUnit(deviceId, channel, knot + 1);
  const weight = (1 - Math.cos(progress * Math.PI)) / 2;
  return from + (to - from) * weight;
}

function round(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function batteryAt(deviceId: string, ms: number): number {
  // Each device starts its cycle at its own phase, so batteries do not drain in step.
  const phase = hashUnit(deviceId, "battery-phase") * BATTERY_CYCLE_MS;
  const progress = ((ms + phase) % BATTERY_CYCLE_MS) / BATTERY_CYCLE_MS;
  return round(100 - progress * 90, 1);
}

function statusAt(deviceId: string, tick: number, batteryPct: number): SimulationSensorStatus {
  if (batteryPct < 5) return "offline";
  if (batteryPct < 15 || hashUnit(deviceId, "status", tick) < 0.005) return "degraded";
  return "ok";
}

function rssiAt(deviceId: string, tick: number): number {
  return Math.round(-70 + smoothNoise(deviceId, "rssi", tick) * 20);
}

function findDefinition(identifier: string): SensorDefinition | undefined {
  return DEFINITIONS.find((item) => item.deviceId === identifier || item.sensorType === identifier);
}

/** Reads a simulated sensor, by device ID or sensor type, at a moment. Returns null for an unknown sensor. */
export function readSimulationSensor(identifier: string, at: Date = new Date()): SimulationReading | null {
  const definition = findDefinition(identifier);
  if (!definition) return null;

  const { deviceId } = definition;
  const tick = Math.floor(at.getTime() / (SENSOR_TICK_SEC * 1000));
  const batteryPct = batteryAt(deviceId, at.getTime());

  let value: number;
  let secondaryValue: number | null = null;

  if (definition.activeShare !== undefined) {
    const block = Math.floor(tick / BINARY_BLOCK_TICKS);
    value = hashUnit(deviceId, "state", block) < definition.activeShare ? 1 : 0;
    if (definition.secondary) {
      const span = definition.secondary.max - definition.secondary.min;
      secondaryValue = value
        ? Math.floor(definition.secondary.min + hashUnit(deviceId, "secondary", tick) * (span + 1))
        : 0;
    }
  } else {
    const span = definition.max - definition.min;
    // A little jitter on each tick keeps the line from looking drawn.
    const jitter = (hashUnit(deviceId, "jitter", tick) - 0.5) * 0.02;
    const noise = Math.min(1, Math.max(0, smoothNoise(deviceId, "value", tick) + jitter));
    value = round(definition.min + noise * span, definition.decimals);
    if (definition.secondary) {
      const secondarySpan = definition.secondary.max - definition.secondary.min;
      secondaryValue = round(definition.secondary.min + smoothNoise(deviceId, "secondary", tick) * secondarySpan, 1);
    }
  }

  return {
    deviceId,
    sensorType: definition.sensorType,
    timestamp: new Date(tick * SENSOR_TICK_SEC * 1000),
    sequence: tick,
    status: statusAt(deviceId, tick, batteryPct),
    batteryPct,
    signalRssiDbm: rssiAt(deviceId, tick),
    value,
    unit: definition.unit,
    secondaryValue,
    secondaryUnit: definition.secondary?.unit ?? null,
  };
}

/** Lists the simulated sensors with their state at a moment. */
export function listSimulationSensors(at: Date = new Date()): SimulationSensorDevice[] {
  return DEFINITIONS.map((definition) => {
    const reading = readSimulationSensor(definition.deviceId, at)!;
    return {
      deviceId: definition.deviceId,
      sensorType: definition.sensorType,
      label: definition.label,
      status: reading.status,
      enabled: true,
      batteryPct: reading.batteryPct,
      signalRssiDbm: reading.signalRssiDbm,
      intervalSeconds: SENSOR_TICK_SEC,
      measurementRange: { min: definition.min, max: definition.max, unit: definition.unit },
    };
  });
}
