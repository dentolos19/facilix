import type { RecentAlert } from "#/lib/functions/analytics";
import type { OverallStatus } from "#/lib/monitoring/health";
import type { PlacedItemType } from "#/lib/placed-items";

/*
 * What the assistant's tools send for the cards under an answer. Browsers keep these with the conversation, so a new
 * field must be optional.
 */

export interface UiFacilitySummary {
  facilityName: string;
  zoneCount: number;
  deviceCount: number;
  onlineCount: number;
  errorCount: number;
  offlineCount: number;
  healthScore: number | null;
  /** Missing from conversations saved before it was added. */
  overallStatus?: OverallStatus;
}

export interface UiFacilityMapItem {
  id: string;
  type: PlacedItemType;
  name: string;
  status: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface UiFacilityMap {
  items: UiFacilityMapItem[];
}

export interface UiDeviceEntry {
  id: string;
  name: string;
  type: string;
  status: string;
  zoneName: string | null;
  latestReading: { value: number; unit: string } | null;
}

export interface UiSensorHistoryEntry {
  deviceId: string;
  deviceName: string;
  sensorType: string;
  value: number;
  unit: string;
  timestamp: string;
}

export interface UiSensorHistory {
  /** Newest first. */
  readings: UiSensorHistoryEntry[];
}

export interface UiEventList {
  events: RecentAlert[];
}

export interface UiMediaEntry {
  id: string;
  kind: "image" | "video" | "unknown";
  source: "recording" | "detection" | "event";
  name: string;
  url: string;
  durationSec?: number | null;
  createdAt: string;
}

export interface UiMediaGallery {
  entries: UiMediaEntry[];
}

export interface UiMediaInspection {
  assetName: string;
  assetType: string;
  assetUrl: string;
  answer: string;
}

export type UiPayload =
  | { kind: "facility-summary"; data: UiFacilitySummary }
  | { kind: "facility-map"; data: UiFacilityMap }
  | { kind: "device-list"; data: UiDeviceEntry[] }
  | { kind: "sensor-history"; data: UiSensorHistory }
  | { kind: "event-list"; data: UiEventList }
  | { kind: "media-gallery"; data: UiMediaGallery }
  | { kind: "media-inspection"; data: UiMediaInspection };
