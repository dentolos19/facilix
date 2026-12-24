import { isRecord } from "#/lib/json";

/** The box around a detection from its top left corner, or `null` when it has none that can be drawn. */
export function getDetectionRect(item: { box?: unknown; detection?: unknown; prediction?: unknown }) {
  if (isRecord(item.box)) {
    const { xmax, xmin, ymax, ymin } = item.box;
    if (isFiniteNumber(xmin) && isFiniteNumber(ymin) && isFiniteNumber(xmax) && isFiniteNumber(ymax)) {
      if (xmax > xmin && ymax > ymin) return { height: ymax - ymin, width: xmax - xmin, x: xmin, y: ymin };
    }
  }

  // The model measures from the center of the object.
  const prediction = isRecord(item.prediction) ? item.prediction : item.detection;
  if (!isRecord(prediction)) return null;
  const { height, width, x, y } = prediction;
  if (!isFiniteNumber(x) || !isFiniteNumber(y) || !isFiniteNumber(width) || !isFiniteNumber(height)) return null;
  if (width <= 0 || height <= 0) return null;
  return { height, width, x: x - width / 2, y: y - height / 2 };
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}
