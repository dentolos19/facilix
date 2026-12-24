import { CctvIcon, Grid3x3Icon, type LucideIcon, RadioIcon, ThermometerIcon } from "lucide-react";

import type { PlacedItemType } from "#/lib/placed-items";

/** What the palette in Edit mode offers. */
export const PLACEABLE_ITEMS: {
  label: PlacedItemType;
  icon: LucideIcon;
  description: string;
  color: string;
  /** The tile behind the icon. */
  tint: string;
}[] = [
  {
    color: "text-blue-600 dark:text-blue-400",
    description: "A room or area",
    icon: Grid3x3Icon,
    label: "Zone",
    tint: "bg-blue-500/10",
  },
  {
    color: "text-emerald-600 dark:text-emerald-400",
    description: "A camera with video analysis",
    icon: CctvIcon,
    label: "CCTV",
    tint: "bg-emerald-500/10",
  },
  {
    color: "text-violet-600 dark:text-violet-400",
    description: "Temperature, air, doors, and more",
    icon: ThermometerIcon,
    label: "Sensor",
    tint: "bg-violet-500/10",
  },
  {
    color: "text-cyan-600 dark:text-cyan-400",
    description: "A gateway or access point",
    icon: RadioIcon,
    label: "Signal",
    tint: "bg-cyan-500/10",
  },
];
