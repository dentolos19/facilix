/**
 * Log policy
 *
 * The platform records every observation as a *log*. Most logs are transient
 * and live only in the Observer DO for container diagnostics. A subset of
 * logs are important enough to become *events*: persisted to D1 and shown in
 * the facility's Events panel.
 *
 * Users can opt extra (non-important) log types into events per facility via
 * Facility Settings > Events.
 */

import { formatLabel } from "#/lib/format";

export type LogSeverity = "info" | "warn" | "error";

export interface LogTypeDescriptor {
  type: string;
  label: string;
  category: "monitoring" | "cctv" | "sensor";
  description: string;
  /** Whether this log is important by default and cannot be disabled. */
  important: boolean;
  /** Whether this log is high-volume and should warn the user before enabling. */
  highVolume?: boolean;
}

export const LOG_TYPES: LogTypeDescriptor[] = [
  {
    type: "monitoring:started",
    label: "Monitoring Started",
    category: "monitoring",
    description: "Monitoring was turned on.",
    important: true,
    highVolume: false,
  },
  {
    type: "monitoring:ready",
    label: "Monitoring Ready",
    category: "monitoring",
    description: "Every camera and sensor is being watched.",
    important: true,
    highVolume: false,
  },
  {
    type: "monitoring:heartbeat",
    label: "Monitoring Check-In",
    category: "monitoring",
    description: "Monitoring reports that it is still running.",
    important: false,
    highVolume: true,
  },
  {
    type: "monitoring:stopping",
    label: "Monitoring Stopping",
    category: "monitoring",
    description: "Monitoring is finishing its work before it stops.",
    important: true,
    highVolume: false,
  },
  {
    type: "monitoring:stopped",
    label: "Monitoring Stopped",
    category: "monitoring",
    description: "Monitoring was turned off.",
    important: true,
    highVolume: false,
  },
  {
    type: "cctv:anomaly",
    label: "Anomaly Detected",
    category: "cctv",
    description: "A camera saw something it should not see.",
    important: true,
    highVolume: false,
  },
  {
    type: "cctv:segment:stored",
    label: "Recording Saved",
    category: "cctv",
    description: "A camera recording was saved.",
    important: false,
    highVolume: true,
  },
  {
    type: "cctv:segment:analyzed",
    label: "Recording Analyzed",
    category: "cctv",
    description: "A camera recording was checked by its plugins.",
    important: false,
    highVolume: true,
  },
  {
    type: "cctv:detection:alert",
    label: "Detection Alert",
    category: "cctv",
    description: "A plugin found something that breaks one of its rules.",
    important: true,
    highVolume: false,
  },
  {
    type: "sensor:reading",
    label: "Sensor Reading",
    category: "sensor",
    description: "A sensor reported a measurement.",
    important: false,
    highVolume: true,
  },
  {
    type: "sensor:alert",
    label: "Sensor Alert",
    category: "sensor",
    description: "A sensor passed its threshold.",
    important: true,
    highVolume: false,
  },
];

/** Also written by the monitor, but never offered in the settings. */
const OTHER_LABELS: Record<string, string> = {
  "cctv:error": "Camera Failed",
  "cctv:monitoring:started": "Camera Connected",
  "cctv:segment:error": "Recording Failed",
  "monitoring:error": "Monitoring Failed",
  "sensor:error": "Sensor Failed",
  "sensor:monitoring:started": "Sensor Connected",
};

/** The name of a log type as people read it. */
export function logTypeLabel(type: string): string {
  return LOG_TYPES.find((logType) => logType.type === type)?.label ?? OTHER_LABELS[type] ?? formatLabel(type);
}

export const LOG_CATEGORY_LABELS: Record<LogTypeDescriptor["category"], string> = {
  cctv: "Cameras",
  monitoring: "Monitoring",
  sensor: "Sensors",
};

const IMPORTANT_LOG_TYPES = new Set(LOG_TYPES.filter((lt) => lt.important).map((lt) => lt.type));

/** Per-facility settings for which non-important logs become events. */
export interface FacilitySettings {
  globalEvents: {
    /** Log types the user explicitly wants as events. */
    enabledLogTypes: string[];
  };
}

export const DEFAULT_FACILITY_SETTINGS: FacilitySettings = {
  globalEvents: {
    enabledLogTypes: [],
  },
};

/**
 * Returns true if a log is important enough to be an event regardless of
 * user preferences. Warnings and errors are always events.
 */
function isImportantLog(type: string, severity: LogSeverity): boolean {
  if (severity === "warn" || severity === "error") return true;
  return IMPORTANT_LOG_TYPES.has(type);
}

/**
 * Returns true if a log should be persisted to D1 and shown as an event.
 * Important logs are always included. Non-important logs are included only
 * when the facility settings opt the specific log type in.
 */
export function shouldShowInGlobalEvents(type: string, severity: LogSeverity, settings: FacilitySettings): boolean {
  if (isImportantLog(type, severity)) return true;
  return settings.globalEvents.enabledLogTypes.includes(type);
}

/** Group known log types by category, preserving declaration order. */
export function logTypesByCategory(): Record<LogTypeDescriptor["category"], LogTypeDescriptor[]> {
  const result: Record<LogTypeDescriptor["category"], LogTypeDescriptor[]> = {
    monitoring: [],
    cctv: [],
    sensor: [],
  };
  for (const lt of LOG_TYPES) {
    result[lt.category].push(lt);
  }
  return result;
}

/** Normalize partial settings into a complete shape with defaults. */
export function normalizeFacilitySettings(partial?: Partial<FacilitySettings>): FacilitySettings {
  return {
    globalEvents: {
      enabledLogTypes: partial?.globalEvents?.enabledLogTypes ?? DEFAULT_FACILITY_SETTINGS.globalEvents.enabledLogTypes,
    },
  };
}
