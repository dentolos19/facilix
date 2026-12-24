import type { Dispatch, Ref, SetStateAction } from "react";

import type { JsonObject } from "#/lib/json";
import type { DeviceStatus } from "#/lib/monitoring/device-status";
import type { LayerMove, PlacedItem, PlacedItemType } from "#/lib/placed-items";

export type EditMode = "monitoring" | "edit";

export interface CanvasEditorHandle {
  fit: (items: PlacedItem[]) => void;
  /** The map point in the middle of the screen. */
  getCenter: () => { x: number; y: number };
}

export interface CanvasEditorProps {
  ref: Ref<CanvasEditorHandle>;
  /** How much of the right edge a panel covers. The map fits into what is left. */
  insetRight: number;
  /** A device to mark, such as the one behind the event under the pointer. */
  highlightedItemId: string | null;
  readOnly: boolean;
  placedItems: PlacedItem[];
  selectedItemId: string | null;
  /** Every item selected with the marquee or Shift, which Delete and dragging act on. */
  selectedItemIds: Set<string>;
  /** What each device is doing now, by device ID. Left out in Edit mode. */
  statuses?: Record<string, DeviceStatus>;
  /** Adds an item around a map point. */
  onAddItem: (type: PlacedItemType, center: { x: number; y: number }) => void;
  onDeleteItems: (ids: string[]) => void;
  /** Offers to edit the layout from an empty map that is only shown. */
  onEditLayout?: () => void;
  onHoverItem: (id: string | null) => void;
  onHoverMove: (x: number, y: number) => void;
  onMoveItems: (positions: Map<string, { x: number; y: number }>) => void;
  onOpenDevice?: (id: string) => void;
  onReorderItem: (id: string, move: LayerMove) => void;
  onSelectItem: (id: string | null) => void;
  onSelectItems: Dispatch<SetStateAction<Set<string>>>;
  onUpdateItem: (id: string, patch: Partial<Pick<PlacedItem, "x" | "y" | "width" | "height">>) => void;
}

export interface PropertiesPanelProps {
  placedItems: PlacedItem[];
  selectedItemId: string | null;
  onUpdateItem: (id: string, data: Partial<Pick<PlacedItem, "name" | "notes"> & { props: JsonObject }>) => void;
  onUpdateLayout: (id: string, patch: Partial<Pick<PlacedItem, "x" | "y" | "width" | "height">>) => void;
  onDeleteItem: (id: string) => void;
}
