import { ScrollArea } from "#/components/ui/scroll-area";
import { PLACEABLE_ITEMS } from "#/routes/(platform)/facility.$id/-helpers/constants";
import type { PlacedItem, PlacedItemType } from "#/routes/(platform)/facility.$id/-helpers/types";

import { DeviceRows } from "./device-list";

/** What can be added to the map in Edit mode, and what is already on it. */
export function ComponentPalette({
  items,
  onAddItem,
  onSelectItem,
  selectedId,
}: {
  items: PlacedItem[];
  onAddItem: (type: PlacedItemType) => void;
  onSelectItem: (id: string) => void;
  selectedId: string | null;
}) {
  return (
    <ScrollArea className="h-full">
      <section className="p-4">
        <h2 className="font-heading text-sm font-medium">Add a Component</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          <span className="pointer-coarse:hidden">Drag one onto the map, or select it to place it in the middle.</span>
          <span className="hidden pointer-coarse:inline">Select one to place it in the middle of the map.</span>
        </p>
        <div className="mt-3 flex flex-col gap-1.5">
          {PLACEABLE_ITEMS.map(({ color, description, icon: Icon, label }) => (
            <button
              className="flex min-h-12 cursor-grab items-center gap-3 border px-3 py-2 text-left outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
              draggable
              key={label}
              onClick={() => onAddItem(label)}
              onDragStart={(event) => {
                event.dataTransfer.setData("text/plain", label);
                event.dataTransfer.effectAllowed = "copy";
              }}
              type="button"
            >
              <Icon className={`size-4 shrink-0 ${color}`} />
              <span>
                <span className="block text-sm font-medium md:text-xs">{label}</span>
                <span className="block text-xs text-muted-foreground">{description}</span>
              </span>
            </button>
          ))}
        </div>
      </section>
      {items.length > 0 ? (
        <section className="border-t">
          <h2 className="px-4 pt-4 pb-2 font-heading text-sm font-medium">On This Map</h2>
          <DeviceRows devices={items} onSelect={onSelectItem} selectedId={selectedId} />
        </section>
      ) : null}
    </ScrollArea>
  );
}
