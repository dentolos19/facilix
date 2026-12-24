import type { IconShape, PlacedItemType } from "#/lib/placed-items";

/** Outline colors for items that have no color of their own. */
export const STROKE_COLORS: Record<PlacedItemType, string> = {
  Zone: "#3b82f6",
  CCTV: "#059669",
  Sensor: "#7c3aed",
  Signal: "#0891b2",
};

/** Available icon shapes for each non-zone component type. */
export const ICON_SHAPE_OPTIONS: Record<string, { value: IconShape; label: string }[]> = {
  CCTV: [
    { value: "camera", label: "Camera" },
    { value: "eye", label: "Eye" },
    { value: "video", label: "Video" },
    { value: "monitoring", label: "Monitoring" },
  ],
  Sensor: [
    { value: "wifi", label: "Wi-Fi" },
    { value: "thermometer", label: "Thermometer" },
    { value: "droplet", label: "Humidity" },
    { value: "wind", label: "Wind" },
    { value: "activity", label: "Activity" },
    { value: "sun", label: "Sun" },
  ],
  Signal: [
    { value: "exclamation", label: "Exclamation" },
    { value: "antenna", label: "Antenna" },
    { value: "signal-bars", label: "Signal Bars" },
    { value: "satellite", label: "Satellite" },
  ],
};
