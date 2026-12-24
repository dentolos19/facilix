import { ScrollArea } from "#/components/ui/scroll-area";
import { PLACEABLE_ITEMS } from "#/lib/placeable-items";
import type { PlacedItemType } from "#/lib/placed-items";
import { cn } from "#/lib/utils";

import { PanelHeading } from "./details-panel";

/** What can be added to the map in Edit mode. */
export function ComponentPalette({ onAddItem }: { onAddItem: (type: PlacedItemType) => void }) {
  return (
    <ScrollArea className="h-full">
      <div className="flex flex-col gap-4 p-4">
        <div className="flex flex-col gap-1">
          <PanelHeading as="h2">Components</PanelHeading>
          <p className="text-xs leading-relaxed text-muted-foreground">
            <span className="pointer-coarse:hidden">
              Drag an item onto the map, or select it to place it in the middle.
            </span>
            <span className="hidden pointer-coarse:inline">Select an item to place it in the middle of the map.</span>
          </p>
        </div>
        <div className="flex flex-col gap-1.5">
          {PLACEABLE_ITEMS.map(({ color, description, icon: Icon, label, tint }) => (
            <button
              className="flex cursor-grab items-center gap-3 px-3 py-2.5 text-left text-xs outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
              draggable
              key={label}
              onClick={() => onAddItem(label)}
              onDragStart={(event) => {
                event.dataTransfer.setData("text/plain", label);
                event.dataTransfer.effectAllowed = "copy";
              }}
              type="button"
            >
              <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg", tint)}>
                <Icon className={cn("size-4", color)} />
              </span>
              <span>
                <span className="block font-medium">{label}</span>
                <span className="block text-muted-foreground">{description}</span>
              </span>
            </button>
          ))}
        </div>
      </div>
    </ScrollArea>
  );
}
