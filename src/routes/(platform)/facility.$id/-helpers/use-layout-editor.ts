import { useCallback, useRef, useState } from "react";

import type { PlacedItem } from "#/lib/placed-items";

import { LayoutHistory } from "./history";

/** The map layout, with undo and redo, and whether it still needs saving. */
export function useLayoutEditor() {
  const [items, setItems] = useState<PlacedItem[]>([]);
  const [isDirty, setIsDirty] = useState(false);
  const [{ canRedo, canUndo }, setSteps] = useState({ canRedo: false, canUndo: false });
  /** The newest layout, for saves and for edits that follow each other before the next render. */
  const itemsRef = useRef(items);
  const [history] = useState(() => new LayoutHistory());

  const show = useCallback((next: PlacedItem[]) => {
    itemsRef.current = next;
    setItems(next);
  }, []);

  const change = useCallback(
    (next: PlacedItem[]) => {
      show(next);
      setSteps({ canRedo: history.canRedo, canUndo: history.canUndo });
      setIsDirty(true);
    },
    [history, show],
  );

  /** Applies one edit as one undo step. Edits with the same key that follow quickly share a step. */
  const edit = useCallback(
    (apply: (current: PlacedItem[]) => PlacedItem[], key?: string) => {
      const next = apply(itemsRef.current);
      if (next === itemsRef.current) return;
      history.record(itemsRef.current, key);
      change(next);
    },
    [change, history],
  );

  const undo = useCallback(() => {
    const previous = history.undo(itemsRef.current);
    if (previous) change(previous);
  }, [change, history]);

  const redo = useCallback(() => {
    const next = history.redo(itemsRef.current);
    if (next) change(next);
  }, [change, history]);

  /** Marks a layout as saved, unless it was edited while the request ran. */
  const markSaved = useCallback((saved: PlacedItem[]) => {
    if (itemsRef.current === saved) setIsDirty(false);
  }, []);

  return { canRedo, canUndo, edit, isDirty, items, itemsRef, load: show, markSaved, redo, undo };
}
