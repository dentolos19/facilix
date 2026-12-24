import { z } from "zod";

import { isRecord, type JsonObject, type JsonValue } from "#/lib/json";
import {
  DEFAULT_PROPS,
  DEFAULT_SIZES,
  PLACED_ITEM_TYPES,
  type PlacedItem,
  recomputeZoneLinks,
} from "#/lib/placed-items";

const FACILITY_LAYOUT_FORMAT = "facilix-facility-layout";
const FACILITY_LAYOUT_VERSION = 1;
export const MAX_FACILITY_NAME_LENGTH = 100;
export const MAX_LAYOUT_IMAGE_BYTES = 8 * 1024 * 1024;
export const LAYOUT_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

interface FacilityLayoutDocument {
  format: typeof FACILITY_LAYOUT_FORMAT;
  version: typeof FACILITY_LAYOUT_VERSION;
  facilityName: string;
  canvas: { width: number; height: number };
  items: PlacedItem[];
}

const FORBIDDEN_JSON_KEYS = new Set(["__proto__", "constructor", "prototype"]);

const importedItemSchema = z.object({
  id: z.string().min(1),
  type: z.enum(PLACED_ITEM_TYPES),
  x: z.number(),
  y: z.number(),
  width: z.number().positive(),
  height: z.number().positive(),
  zoneId: z.string().nullable(),
  name: z.string(),
  status: z.string(),
  notes: z.string(),
  props: z.record(z.string(), z.json()),
});

export function parseImportedFacilityLayout(value: unknown, currentItems: PlacedItem[]): PlacedItem[] {
  const result = z.object({ items: z.array(importedItemSchema) }).safeParse(value);
  if (!result.success) throw new Error("The JSON file does not contain a valid facility layout.");

  const existingTypes = new Map(currentItems.map((item) => [item.id, item.type]));
  const idMap = new Map<string, string>();
  const items = result.data.items.map((item) => {
    if (idMap.has(item.id)) throw new Error("The layout contains duplicate item IDs.");
    const id = existingTypes.get(item.id) === item.type ? item.id : crypto.randomUUID();
    idMap.set(item.id, id);
    return { ...item, id };
  });

  return recomputeZoneLinks(
    items.map((item) => ({
      ...item,
      zoneId: item.zoneId ? (idMap.get(item.zoneId) ?? null) : null,
    })),
  );
}

function finiteNumber(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function sanitizeJsonValue(value: unknown): JsonValue | undefined {
  if (value === null || typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  if (Array.isArray(value)) {
    return value.map(sanitizeJsonValue).filter((item): item is JsonValue => item !== undefined);
  }
  if (typeof value !== "object") return undefined;

  const result: JsonObject = {};
  for (const [key, child] of Object.entries(value)) {
    if (FORBIDDEN_JSON_KEYS.has(key)) continue;
    const sanitized = sanitizeJsonValue(child);
    if (sanitized !== undefined) result[key] = sanitized;
  }
  return result;
}

function sanitizeProps(value: unknown): JsonObject {
  const sanitized = sanitizeJsonValue(value);
  return isRecord(sanitized) ? (sanitized as JsonObject) : {};
}

/**
 * Converts the model's JSON into safe editor state. Model-provided IDs are
 * remapped so duplicate or malformed IDs cannot collide with persisted rows.
 */
export function parseGeneratedFacilityLayout(
  value: unknown,
  target: { width: number; height: number },
): FacilityLayoutDocument {
  if (!isRecord(value)) throw new Error("The model did not return a JSON object.");
  if (!Array.isArray(value.items)) throw new Error("The model response is missing an items array.");

  const width = clamp(Math.round(target.width), 320, 4096);
  const height = clamp(Math.round(target.height), 240, 4096);
  const modelIdToId = new Map<string, string>();

  const candidates = value.items.slice(0, 100).flatMap((item: unknown, index): PlacedItem[] => {
    if (!isRecord(item)) return [];
    const type = PLACED_ITEM_TYPES.find((itemType) => itemType === item.type);
    if (!type) return [];

    const modelId = typeof item.id === "string" && item.id.length > 0 ? item.id : `item-${index + 1}`;
    const id = crypto.randomUUID();
    modelIdToId.set(modelId, id);
    const defaultSize = DEFAULT_SIZES[type];
    const itemWidth = clamp(Math.round(finiteNumber(item.width, defaultSize.width)), 20, width);
    const itemHeight = clamp(Math.round(finiteNumber(item.height, defaultSize.height)), 20, height);

    return [
      {
        id,
        type,
        x: clamp(Math.round(finiteNumber(item.x, 0)), 0, Math.max(0, width - itemWidth)),
        y: clamp(Math.round(finiteNumber(item.y, 0)), 0, Math.max(0, height - itemHeight)),
        width: itemWidth,
        height: itemHeight,
        zoneId: typeof item.zoneId === "string" ? item.zoneId : null,
        name:
          typeof item.name === "string" && item.name.trim().length > 0
            ? item.name.trim().slice(0, 120)
            : `${type} ${index + 1}`,
        status: typeof item.status === "string" ? item.status.slice(0, 40) : type === "Zone" ? "—" : "unknown",
        notes: typeof item.notes === "string" ? item.notes.slice(0, 1000) : "",
        props: { ...DEFAULT_PROPS[type], ...sanitizeProps(item.props) },
      },
    ];
  });

  if (candidates.length === 0) throw new Error("The model could not identify any facility elements in the image.");

  const items = candidates.map((item) => ({
    ...item,
    zoneId: item.zoneId ? (modelIdToId.get(item.zoneId) ?? null) : null,
  }));

  return {
    format: FACILITY_LAYOUT_FORMAT,
    version: FACILITY_LAYOUT_VERSION,
    facilityName:
      typeof value.facilityName === "string" && value.facilityName.trim()
        ? value.facilityName.trim().slice(0, 120)
        : "Imported facility",
    canvas: { width, height },
    items: recomputeZoneLinks(items),
  };
}

export function createFacilityLayoutDocument(
  facilityName: string,
  items: PlacedItem[],
  canvas: { width: number; height: number },
): FacilityLayoutDocument {
  return {
    format: FACILITY_LAYOUT_FORMAT,
    version: FACILITY_LAYOUT_VERSION,
    facilityName,
    canvas: {
      width: Math.max(0, Math.round(canvas.width)),
      height: Math.max(0, Math.round(canvas.height)),
    },
    items,
  };
}

/** Asks the server to read a floor plan. The items fit the canvas, or a default size without one. */
export async function readLayoutImage(file: File, canvas?: { width: number; height: number }): Promise<PlacedItem[]> {
  if (!LAYOUT_IMAGE_TYPES.includes(file.type)) throw new Error("Use a JPEG, PNG, or WebP image.");
  if (file.size === 0 || file.size > MAX_LAYOUT_IMAGE_BYTES) throw new Error("The image must be smaller than 8 MB.");

  const formData = new FormData();
  formData.append("image", file);
  if (canvas) {
    formData.append("canvasWidth", String(canvas.width));
    formData.append("canvasHeight", String(canvas.height));
  }

  const response = await fetch("/api/layouts", { method: "POST", body: formData });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = isRecord(payload) && typeof payload.error === "string" ? payload.error : "";
    throw new Error(message || "Failed to generate the facility layout.");
  }
  if (!isRecord(payload) || !Array.isArray(payload.items)) {
    throw new Error("The layout generator returned an unusable JSON response.");
  }
  return payload.items;
}
