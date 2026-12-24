import type { PlacedItem } from "#/lib/placed-items";

/** Edits with the same key this close together, such as typing a name, undo as one. */
const MERGE_WINDOW_MS = 1_000;

function copy(items: PlacedItem[]): PlacedItem[] {
  return items.map((item) => ({ ...item, props: { ...item.props } }));
}

/** Undo and redo for the map layout. */
export class LayoutHistory {
  #lastEdit: { key: string; time: number } | null = null;
  #redo: PlacedItem[][] = [];
  #undo: PlacedItem[][] = [];

  get canRedo(): boolean {
    return this.#redo.length > 0;
  }

  get canUndo(): boolean {
    return this.#undo.length > 0;
  }

  /** Remembers the layout as it was before an edit. */
  record(before: PlacedItem[], key?: string, now = Date.now()): void {
    const isMerged = key !== undefined && this.#lastEdit?.key === key && now - this.#lastEdit.time < MERGE_WINDOW_MS;
    this.#lastEdit = key === undefined ? null : { key, time: now };
    this.#redo = [];
    if (!isMerged) this.#undo.push(copy(before));
  }

  redo(current: PlacedItem[]): PlacedItem[] | null {
    return this.#restore(this.#redo, this.#undo, current);
  }

  undo(current: PlacedItem[]): PlacedItem[] | null {
    return this.#restore(this.#undo, this.#redo, current);
  }

  #restore(from: PlacedItem[][], to: PlacedItem[][], current: PlacedItem[]): PlacedItem[] | null {
    const items = from.pop();
    if (!items) return null;
    this.#lastEdit = null;
    to.push(copy(current));
    return items;
  }
}
