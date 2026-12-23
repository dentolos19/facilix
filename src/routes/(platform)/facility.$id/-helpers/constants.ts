import { CctvIcon, Grid3x3Icon, type LucideIcon, RadioIcon, ThermometerIcon } from "lucide-react";

import type { PlacedItemType } from "./types";

/** Visual dimensions and colours for each component type (fallback defaults). */
export const ITEM_DEFS: Record<
  PlacedItemType,
  { width: number; height: number; fill: string; stroke: string; label: string }
> = {
  Zone: { width: 140, height: 90, fill: "rgba(59,130,246,0.08)", stroke: "#3b82f6", label: "Zone" },
  CCTV: { width: 36, height: 36, fill: "#10b981", stroke: "#059669", label: "CCTV" },
  Sensor: { width: 36, height: 36, fill: "#8b5cf6", stroke: "#7c3aed", label: "Sensor" },
  Signal: { width: 36, height: 36, fill: "#06b6d4", stroke: "#0891b2", label: "Signal" },
};

/** What the palette in Edit mode offers. */
export const PLACEABLE_ITEMS: {
  label: PlacedItemType;
  icon: LucideIcon;
  description: string;
  color: string;
}[] = [
  { color: "text-blue-600 dark:text-blue-400", description: "A room or area", icon: Grid3x3Icon, label: "Zone" },
  {
    color: "text-emerald-600 dark:text-emerald-400",
    description: "A camera with video analysis",
    icon: CctvIcon,
    label: "CCTV",
  },
  {
    color: "text-violet-600 dark:text-violet-400",
    description: "Temperature, air, doors, and more",
    icon: ThermometerIcon,
    label: "Sensor",
  },
  {
    color: "text-cyan-600 dark:text-cyan-400",
    description: "A gateway or access point",
    icon: RadioIcon,
    label: "Signal",
  },
];
