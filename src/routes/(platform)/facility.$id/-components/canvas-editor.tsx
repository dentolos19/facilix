import type Konva from "konva";
import {
  ArrowDownIcon,
  ArrowDownToLineIcon,
  ArrowUpIcon,
  ArrowUpToLineIcon,
  MaximizeIcon,
  MinusIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react";
import { useTheme } from "next-themes";
import { useCallback, useEffect, useEffectEvent, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import { Circle, Group, Layer, Path, Rect, Stage, Text, Transformer } from "react-konva";

import { deviceStatusStyle, type StatusTone } from "#/components/status-indicator";
import { Button } from "#/components/ui/button";
import { formatCount } from "#/lib/format";
import { isMonitored } from "#/lib/monitoring/health";
import { PLACEABLE_ITEMS } from "#/lib/placeable-items";
import { DEFAULT_ICON_SHAPES, type IconShape, type PlacedItem, type PlacedItemType } from "#/lib/placed-items";
import { cn } from "#/lib/utils";

import { STROKE_COLORS } from "../-helpers/constants";
import type { CanvasEditorProps } from "../-helpers/types";
import { useResizeObserver } from "../-helpers/use-resize-observer";
import { type CanvasColors, darkenHex, getCanvasColors, hexToRgba, lightenHex, readableHex } from "../-helpers/utils";
import { fitViewport, mixViewport, revealItem, toMapPoint, type Viewport, zoomViewport } from "../-helpers/viewport";

function normRect(r: { x1: number; y1: number; x2: number; y2: number }) {
  return {
    x: Math.min(r.x1, r.x2),
    y: Math.min(r.y1, r.y2),
    width: Math.abs(r.x2 - r.x1),
    height: Math.abs(r.y2 - r.y1),
  };
}

function hitTest(item: PlacedItem, r: { x: number; y: number; width: number; height: number }): boolean {
  if (item.type === "Zone") {
    return !(
      item.x + item.width < r.x ||
      r.x + r.width < item.x ||
      item.y + item.height < r.y ||
      r.y + r.height < item.y
    );
  }
  const cx = item.x;
  const cy = item.y;
  return cx >= r.x && cx <= r.x + r.width && cy >= r.y && cy <= r.y + r.height;
}

const CANVAS_ICON_PATHS: Record<IconShape, string[]> = {
  camera: [
    "M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z",
    "M12 13m-3 0a3 3 0 1 0 6 0a3 3 0 1 0-6 0",
  ],
  eye: ["M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z", "M12 12m-3 0a3 3 0 1 0 6 0a3 3 0 1 0-6 0"],
  video: ["M23 7l-7 5 7 5V7z", "M3 5h11a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"],
  monitoring: ["M20 3H4a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2z", "M8 21h8", "M12 17v4"],
  wifi: ["M5 13a10 10 0 0 1 14 0", "M8.5 16.5a5 5 0 0 1 7 0", "M12 20h.01"],
  thermometer: ["M14 14.76V3.5a2.5 2.5 0 0 0-5 0v11.26a4 4 0 1 0 5 0z"],
  droplet: ["M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0L12 2.69z"],
  wind: ["M17.7 7.7A2.5 2.5 0 1 1 19.5 12H2", "M9.6 4.6A2 2 0 1 1 11 8H2", "M12.6 19.4A2 2 0 1 0 14 16H2"],
  activity: ["M22 12h-4l-3 9L9 3l-3 9H2"],
  sun: [
    "M12 8a4 4 0 1 0 0 8a4 4 0 0 0 0-8",
    "M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41",
  ],
  exclamation: [
    "M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z",
    "M12 9v4",
    "M12 17h.01",
  ],
  antenna: [
    "M4.9 19.1C1 15.2 1 8.8 4.9 4.9",
    "M7.8 16.2c-2.3-2.3-2.3-6.1 0-8.5",
    "M16.2 7.8c2.3 2.3 2.3 6.1 0 8.5",
    "M19.1 4.9c3.9 3.9 3.9 10.3 0 14.2",
    "M9 18l3-9 3 9",
    "M10.5 14h3",
  ],
  "signal-bars": ["M2 20h.01", "M7 20v-4", "M12 20v-8", "M17 20V8", "M22 20V4"],
  satellite: ["M13 7 9 3 5 7l4 4", "M17 11l4 4-4 4-4-4", "M8 12l4 4", "M16 8l4 4"],
};

function isIconShape(value: string): value is IconShape {
  return value in CANVAS_ICON_PATHS;
}

function CanvasItemIcon({ name }: { name: IconShape }) {
  const scale = 0.72;

  return (
    <Group listening={false} scaleX={scale} scaleY={scale} x={-12 * scale} y={-12 * scale}>
      {CANVAS_ICON_PATHS[name].map((data, index) => (
        <Path
          data={data}
          fill="transparent"
          key={`${name}-${index}`}
          lineCap="round"
          lineJoin="round"
          stroke="#fff"
          strokeScaleEnabled={false}
          strokeWidth={2.15}
        />
      ))}
    </Group>
  );
}

const FONT = "Geist Variable, sans-serif";
const ZOOM_STEP = 1.3;
const GLIDE_MS = 260;
const PULSE_MS = 1_600;
const GRID_STEP = 40;
/** Markers keep a readable size on screen whatever the zoom. */
const MIN_MARKER_SCALE = 0.75;
const MAX_MARKER_SCALE = 1.2;
const MARKER_RADIUS = 18;
/** Below this zoom, markers fill a zone up to its edge, so the name moves out of the way and sits above it. */
const MIN_INSIDE_NAME_SCALE = 0.7;

const STATUS_GLYPH: Partial<Record<StatusTone, string>> = { critical: "×", neutral: "?", warning: "!" };

const LAYER_ACTIONS = [
  { icon: ArrowUpIcon, id: "up", label: "Move Up" },
  { icon: ArrowDownIcon, id: "down", label: "Move Down" },
  { icon: ArrowUpToLineIcon, id: "front", label: "Bring to Front" },
  { icon: ArrowDownToLineIcon, id: "back", label: "Send to Back" },
] as const;

function markerScaleAt(scale: number): number {
  return Math.min(MAX_MARKER_SCALE, Math.max(MIN_MARKER_SCALE, scale));
}

type Point = { x: number; y: number };

/** Dots that move and zoom with the map. Their spacing doubles before they get too dense to look at. */
function gridStyle({ scale, x, y }: Viewport) {
  let step = GRID_STEP * scale;
  while (step < 20) step *= 2;
  return { backgroundPosition: `${x}px ${y}px`, backgroundSize: `${step}px ${step}px` };
}

function mapLabel(items: PlacedItem[]): string {
  const zones = items.filter((item) => item.type === "Zone").length;
  const summary = `Facility map with ${formatCount(items.length - zones, "device")} in ${formatCount(zones, "zone")}.`;
  return `${summary} The list after it has the same items for keyboards and screen readers.`;
}

/** The facility map. Shows where devices are and how they are doing, and lays them out in Edit mode. */
export function CanvasEditor({
  ref,
  highlightedItemId,
  insetRight,
  readOnly,
  placedItems,
  selectedItemId,
  selectedItemIds,
  statuses,
  onAddItem,
  onUpdateItem,
  onMoveItems,
  onSelectItem,
  onSelectItems,
  onOpenDevice,
  onHoverItem,
  onHoverMove,
  onReorderItem,
  onDeleteItems,
  onEditLayout,
}: CanvasEditorProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Konva.Stage>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const glideRef = useRef(0);
  const marqueeRef = useRef<Konva.Rect>(null);
  const marqueeStartRef = useRef<Point | null>(null);
  const dragStartRef = useRef<Map<string, Point> | null>(null);
  const pinchRef = useRef<{ center: Point; distance: number } | null>(null);
  const [size, setSize] = useState({ height: 0, width: 0 });
  const [viewport, setViewport] = useState<Viewport>({ scale: 1, x: 0, y: 0 });
  /** True until the viewer moves the map, so the map keeps fitting while its panel changes size. */
  const [isFitted, setIsFitted] = useState(true);
  const [colors, setColors] = useState<CanvasColors>(getCanvasColors);
  const [contextMenu, setContextMenu] = useState<(Point & { itemId: string }) | null>(null);
  const { resolvedTheme } = useTheme();

  useResizeObserver(containerRef, (entry) => {
    const next = { height: entry.contentRect.height, width: entry.contentRect.width };
    setSize(next);
    if (!isFitted || next.width === 0 || next.height === 0) return;
    cancelAnimationFrame(glideRef.current);
    setViewport(fitViewport(placedItems, { ...next, width: next.width - insetRight }));
  });

  // The theme class lands on <html> after this component renders.
  useEffect(() => {
    const frame = requestAnimationFrame(() => setColors(getCanvasColors()));
    return () => cancelAnimationFrame(frame);
  }, [resolvedTheme]);

  const moveViewport = useCallback((next: Viewport | ((current: Viewport) => Viewport)) => {
    cancelAnimationFrame(glideRef.current);
    setIsFitted(false);
    setViewport(next);
  }, []);

  /** Moves the map over a moment, so the eye can follow where everything went. */
  const glideTo = useCallback((target: Viewport) => {
    cancelAnimationFrame(glideRef.current);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setViewport(target);
      return;
    }
    let from: Viewport | null = null;
    const startedAt = performance.now();
    const step = (now: number) => {
      const progress = Math.min(1, Math.max(0, now - startedAt) / GLIDE_MS);
      setViewport((current) => {
        from ??= current;
        return progress === 1 ? target : mixViewport(from, target, 1 - (1 - progress) ** 3);
      });
      if (progress < 1) glideRef.current = requestAnimationFrame(step);
    };
    glideRef.current = requestAnimationFrame(step);
  }, []);
  useEffect(() => () => cancelAnimationFrame(glideRef.current), []);

  const visibleSize = { ...size, width: size.width - insetRight };

  const fit = () => {
    setIsFitted(true);
    glideTo(fitViewport(placedItems, visibleSize));
  };

  const zoomBy = (factor: number) => {
    setIsFitted(false);
    glideTo(zoomViewport(viewport, factor, { x: visibleSize.width / 2, y: size.height / 2 }));
  };

  // A panel that opens over the map moves the map aside. Once the viewer has moved the map themselves, it only moves
  // when the panel or the edge would hide what they selected.
  const keepInView = useEffectEvent(() => {
    if (size.width === 0) return;
    if (isFitted) {
      glideTo(fitViewport(placedItems, visibleSize));
      return;
    }
    const selected = placedItems.find((item) => item.id === selectedItemId);
    if (selected && readOnly) glideTo(revealItem(viewport, selected, visibleSize));
  });
  useEffect(() => keepInView(), [insetRight, selectedItemId]);

  useImperativeHandle(
    ref,
    () => ({
      fit: (items) => {
        setIsFitted(true);
        glideTo(fitViewport(items, size));
      },
      getCenter: () => toMapPoint(viewport, { x: size.width / 2, y: size.height / 2 }),
    }),
    [glideTo, size, viewport],
  );

  // React listens to wheel events passively, and a passive listener cannot keep the page from zooming.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = container.getBoundingClientRect();
      moveViewport((current) =>
        event.ctrlKey || event.metaKey
          ? zoomViewport(current, Math.exp(-event.deltaY / 200), {
              x: event.clientX - rect.left,
              y: event.clientY - rect.top,
            })
          : { ...current, x: current.x - event.deltaX, y: current.y - event.deltaY },
      );
    };
    container.addEventListener("wheel", handleWheel, { passive: false });
    return () => container.removeEventListener("wheel", handleWheel);
  }, [moveViewport]);

  const hideMarquee = () => {
    marqueeStartRef.current = null;
    marqueeRef.current?.visible(false);
  };

  const readPinch = (event: React.TouchEvent) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const [a, b] = [event.touches[0], event.touches[1]];
    return {
      center: { x: (a.clientX + b.clientX) / 2 - rect.left, y: (a.clientY + b.clientY) / 2 - rect.top },
      distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
    };
  };

  const handleTouchStart = (event: React.TouchEvent) => {
    if (event.touches.length !== 2) return;
    hideMarquee();
    stageRef.current?.stopDrag();
    pinchRef.current = readPinch(event);
  };

  const handleTouchMove = (event: React.TouchEvent) => {
    const previous = pinchRef.current;
    if (!previous || event.touches.length !== 2) return;
    const next = readPinch(event);
    pinchRef.current = next;
    moveViewport((current) => {
      const zoomed = zoomViewport(current, next.distance / Math.max(1, previous.distance), previous.center);
      return {
        ...zoomed,
        x: zoomed.x + next.center.x - previous.center.x,
        y: zoomed.y + next.center.y - previous.center.y,
      };
    });
  };

  const handleTouchEnd = (event: React.TouchEvent) => {
    if (event.touches.length < 2) pinchRef.current = null;
  };

  const handleDrop = (event: React.DragEvent) => {
    if (readOnly) return;
    event.preventDefault();
    const type = event.dataTransfer.getData("text/plain") as PlacedItemType;
    if (!PLACEABLE_ITEMS.some((item) => item.label === type)) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const point = toMapPoint(viewport, { x: event.clientX - rect.left, y: event.clientY - rect.top });
    onAddItem(type, point);
  };

  const isBackground = (event: Konva.KonvaEventObject<Event>) => event.target === event.target.getStage();

  const handleStageDown = (event: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
    setContextMenu(null);
    if (readOnly || !isBackground(event) || pinchRef.current) return;
    const point = stageRef.current?.getRelativePointerPosition();
    if (!point) return;
    marqueeStartRef.current = point;
    marqueeRef.current?.setAttrs({ height: 0, visible: true, width: 0, x: point.x, y: point.y });
  };

  const handleStageMove = () => {
    const start = marqueeStartRef.current;
    const point = stageRef.current?.getRelativePointerPosition();
    if (!start || !point) return;
    marqueeRef.current?.setAttrs(normRect({ x1: start.x, x2: point.x, y1: start.y, y2: point.y }));
  };

  const handleStageUp = () => {
    const start = marqueeStartRef.current;
    const end = stageRef.current?.getRelativePointerPosition();
    hideMarquee();
    if (!start || !end) return;
    const rect = normRect({ x1: start.x, x2: end.x, y1: start.y, y2: end.y });
    const isClick = rect.width * viewport.scale < 4 && rect.height * viewport.scale < 4;
    const ids = isClick ? [] : placedItems.filter((item) => hitTest(item, rect)).map((item) => item.id);
    onSelectItems(new Set(ids));
    if (isClick || ids.length > 0) onSelectItem(ids.at(-1) ?? null);
  };

  const handleItemClick = (item: PlacedItem, event: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
    setContextMenu(null);
    if (!readOnly && "shiftKey" in event.evt && event.evt.shiftKey) {
      onSelectItems((previous) => {
        const next = new Set(previous);
        if (!next.delete(item.id)) next.add(item.id);
        return next;
      });
    } else {
      onSelectItems(new Set([item.id]));
    }
    onSelectItem(item.id);
  };

  const handleItemContextMenu = (item: PlacedItem, event: Konva.KonvaEventObject<PointerEvent>) => {
    event.evt.preventDefault();
    if (!readOnly) setContextMenu({ itemId: item.id, x: event.evt.clientX, y: event.evt.clientY });
  };

  useEffect(() => {
    if (readOnly) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Delete" && event.key !== "Backspace") return;
      const target = event.target as HTMLElement;
      if (target.isContentEditable || target.closest("input, textarea, select, [role=dialog], [role=menu]")) return;
      if (selectedItemIds.size === 0) return;
      onDeleteItems([...selectedItemIds]);
      onSelectItems(new Set());
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedItemIds, readOnly, onDeleteItems, onSelectItems]);

  const handleItemDragStart = (item: PlacedItem) => {
    const ids = selectedItemIds.has(item.id) ? selectedItemIds : new Set([item.id]);
    dragStartRef.current = new Map(placedItems.filter(({ id }) => ids.has(id)).map(({ id, x, y }) => [id, { x, y }]));
  };

  /** Where each dragged item is now. They all move as far as the one under the pointer. */
  const draggedPositions = (item: PlacedItem, node: Konva.Node): Map<string, Point> => {
    const starts = dragStartRef.current;
    const start = starts?.get(item.id);
    if (!starts || !start) return new Map();
    const dx = node.x() - start.x;
    const dy = node.y() - start.y;
    return new Map([...starts].map(([id, { x, y }]) => [id, { x: x + dx, y: y + dy }]));
  };

  const handleItemDragMove = (item: PlacedItem, node: Konva.Node) => {
    for (const [id, position] of draggedPositions(item, node)) {
      if (id !== item.id) node.getLayer()?.findOne(`.placed-${id}`)?.position(position);
    }
  };

  const handleItemDragEnd = (item: PlacedItem, node: Konva.Node) => {
    const positions = draggedPositions(item, node);
    dragStartRef.current = null;
    onMoveItems(new Map([...positions].map(([id, { x, y }]) => [id, { x: Math.round(x), y: Math.round(y) }])));
  };

  const contextMenuItem = placedItems.find((item) => item.id === contextMenu?.itemId);
  // The menu acts on the item it was opened on, and on the whole selection when that item is part of it.
  const menuDeleteIds = contextMenuItem
    ? selectedItemIds.has(contextMenuItem.id)
      ? [...selectedItemIds]
      : [contextMenuItem.id]
    : [];

  return (
    <div
      aria-label={mapLabel(placedItems)}
      className="relative size-full touch-none overflow-hidden bg-background"
      onDragOver={(event) => {
        if (readOnly) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
      }}
      onDrop={handleDrop}
      onTouchCancel={handleTouchEnd}
      onTouchEnd={handleTouchEnd}
      onTouchMove={handleTouchMove}
      onTouchStart={handleTouchStart}
      ref={containerRef}
      role="group"
    >
      <div aria-hidden className="map-grid absolute inset-0" ref={gridRef} style={gridStyle(viewport)} />
      {size.width > 0 && size.height > 0 && (
        <Stage
          className={cn("size-full", readOnly && "cursor-grab active:cursor-grabbing")}
          draggable={readOnly}
          height={size.height}
          onClick={(event) => readOnly && isBackground(event) && onSelectItem(null)}
          onDragMove={(event) => {
            // The grid follows by itself, since the map's position is only stored once the drag ends.
            if (!isBackground(event) || !gridRef.current) return;
            Object.assign(gridRef.current.style, gridStyle({ scale: viewport.scale, ...event.target.position() }));
          }}
          onDragStart={() => cancelAnimationFrame(glideRef.current)}
          onDragEnd={(event) => {
            if (!isBackground(event)) return;
            const { x, y } = event.target.position();
            moveViewport((current) => ({ ...current, x, y }));
          }}
          onMouseDown={handleStageDown}
          onMouseMove={handleStageMove}
          onMouseUp={handleStageUp}
          onTap={(event) => readOnly && isBackground(event) && onSelectItem(null)}
          onTouchEnd={handleStageUp}
          onTouchMove={handleStageMove}
          onTouchStart={handleStageDown}
          ref={stageRef}
          scaleX={viewport.scale}
          scaleY={viewport.scale}
          width={size.width}
          x={viewport.x}
          y={viewport.y}
        >
          <Layer>
            {placedItems.map((item) => {
              const shapeProps = {
                colors,
                isDark: resolvedTheme === "dark",
                isMultiSelected: selectedItemIds.has(item.id),
                isHighlighted: item.id === highlightedItemId,
                isSelected: item.id === selectedItemId,
                item,
                onClick: (event: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => handleItemClick(item, event),
                onContextMenu: (event: Konva.KonvaEventObject<PointerEvent>) => handleItemContextMenu(item, event),
                onDragEnd: (event: Konva.KonvaEventObject<DragEvent>) => handleItemDragEnd(item, event.target),
                onDragMove: (event: Konva.KonvaEventObject<DragEvent>) => handleItemDragMove(item, event.target),
                onDragStart: () => handleItemDragStart(item),
                onHover: (event: Konva.KonvaEventObject<MouseEvent> | null) => {
                  onHoverItem(event ? item.id : null);
                  if (event) onHoverMove(event.evt.clientX, event.evt.clientY);
                },
                readOnly,
                scale: viewport.scale,
              };
              return item.type === "Zone" ? (
                <ZoneShape {...shapeProps} key={item.id} onUpdateItem={onUpdateItem} />
              ) : (
                <DeviceShape
                  {...shapeProps}
                  key={item.id}
                  onOpenDevice={onOpenDevice}
                  status={isMonitored(item.type) ? statuses?.[item.id] : undefined}
                />
              );
            })}
          </Layer>
          {/* A layer of its own, so drawing the selection box does not redraw every item. */}
          <Layer listening={false}>
            <Rect
              dash={[4, 4]}
              fill="rgba(59, 130, 246, 0.08)"
              ref={marqueeRef}
              stroke="rgba(59, 130, 246, 0.8)"
              strokeScaleEnabled={false}
              strokeWidth={1}
              visible={false}
            />
          </Layer>
        </Stage>
      )}

      {placedItems.length === 0 && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1 p-6 text-center">
          <p className="text-sm font-medium">This map is empty</p>
          <p className="max-w-xs text-sm text-muted-foreground">
            {readOnly
              ? "Edit the layout to add zones, cameras, and sensors."
              : "Add a component from the list, or import a layout or floor plan from the File menu."}
          </p>
          {readOnly && onEditLayout ? (
            <Button className="pointer-events-auto mt-3" onClick={onEditLayout} variant="outline">
              <PencilIcon data-icon="inline-start" />
              Edit Layout
            </Button>
          ) : null}
        </div>
      )}

      {placedItems.length > 0 && (
        <div
          className="absolute bottom-3 flex bg-background transition-[right] duration-200 ease-out"
          style={{ right: insetRight + 12 }}
        >
          <Button aria-label="Zoom out" onClick={() => zoomBy(1 / ZOOM_STEP)} size="icon-sm" variant="outline">
            <MinusIcon />
          </Button>
          <Button
            aria-label="Zoom in"
            className="-ml-px"
            onClick={() => zoomBy(ZOOM_STEP)}
            size="icon-sm"
            variant="outline"
          >
            <PlusIcon />
          </Button>
          <Button
            aria-label="Show the whole map"
            className="-ml-px"
            disabled={isFitted}
            onClick={fit}
            size="icon-sm"
            variant="outline"
          >
            <MaximizeIcon />
          </Button>
        </div>
      )}

      {contextMenu && contextMenuItem && (
        <ItemMenu
          deleteCount={menuDeleteIds.length}
          name={contextMenuItem.name || contextMenuItem.type}
          onClose={() => setContextMenu(null)}
          onDelete={() => {
            onDeleteItems(menuDeleteIds);
            onSelectItems(new Set());
          }}
          onReorder={(move) => onReorderItem(contextMenuItem.id, move)}
          x={contextMenu.x}
          y={contextMenu.y}
        />
      )}
    </div>
  );
}

function ItemMenu({
  deleteCount,
  name,
  onClose,
  onDelete,
  onReorder,
  x,
  y,
}: Point & {
  deleteCount: number;
  name: string;
  onClose: () => void;
  onDelete: () => void;
  onReorder: (move: (typeof LAYER_ACTIONS)[number]["id"]) => void;
}) {
  const menuRef = useRef<HTMLDivElement>(null);

  // Opens beside the pointer, and stays inside the window near its edges.
  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    menu.style.left = `${Math.max(8, Math.min(x, window.innerWidth - menu.offsetWidth - 8))}px`;
    menu.style.top = `${Math.max(8, Math.min(y, window.innerHeight - menu.offsetHeight - 8))}px`;
    menu.querySelector("button")?.focus();
  }, [x, y]);

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) onClose();
    };
    window.addEventListener("pointerdown", handlePointerDown);
    return () => window.removeEventListener("pointerdown", handlePointerDown);
  }, [onClose]);

  const itemClass =
    "flex min-h-8 w-full items-center gap-2 px-2.5 text-left text-xs outline-none hover:bg-accent focus:bg-accent pointer-coarse:min-h-11 [&_svg]:size-4";

  return (
    <div
      aria-label={`Actions for ${name}`}
      className="fixed z-50 min-w-44 border bg-popover p-1 text-popover-foreground shadow-md"
      onClick={onClose}
      onKeyDown={(event) => {
        if (event.key === "Escape" || event.key === "Tab") {
          event.preventDefault();
          onClose();
        }
        if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
        event.preventDefault();
        const buttons = [...event.currentTarget.querySelectorAll("button")];
        const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
        const step = event.key === "ArrowDown" ? 1 : -1;
        buttons[(index + step + buttons.length) % buttons.length].focus();
      }}
      ref={menuRef}
      role="menu"
    >
      <p className="truncate px-2.5 py-1.5 text-xs text-muted-foreground">{name}</p>
      {LAYER_ACTIONS.map(({ icon: Icon, id, label }) => (
        <button className={itemClass} key={id} onClick={() => onReorder(id)} role="menuitem" type="button">
          <Icon aria-hidden />
          {label}
        </button>
      ))}
      <button
        className={cn(itemClass, "mt-1 border-t text-destructive")}
        onClick={onDelete}
        role="menuitem"
        type="button"
      >
        <Trash2Icon aria-hidden />
        {deleteCount > 1 ? `Delete ${deleteCount} Items` : "Delete"}
      </button>
    </div>
  );
}

interface ShapeProps {
  colors: CanvasColors;
  isDark: boolean;
  isHighlighted: boolean;
  isMultiSelected: boolean;
  isSelected: boolean;
  item: PlacedItem;
  onClick: (event: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => void;
  onContextMenu: (event: Konva.KonvaEventObject<PointerEvent>) => void;
  onDragEnd: (event: Konva.KonvaEventObject<DragEvent>) => void;
  onDragMove: (event: Konva.KonvaEventObject<DragEvent>) => void;
  onDragStart: () => void;
  onHover: (event: Konva.KonvaEventObject<MouseEvent> | null) => void;
  readOnly: boolean;
  scale: number;
}

/** Pointer handling that zones and devices share. */
function shapeHandlers({
  item,
  onClick,
  onContextMenu,
  onDragEnd,
  onDragMove,
  onDragStart,
  onHover,
  readOnly,
}: ShapeProps) {
  const setCursor = (event: Konva.KonvaEventObject<MouseEvent>, cursor: string) => {
    const container = event.target.getStage()?.container();
    if (container) container.style.cursor = cursor;
  };
  return {
    draggable: !readOnly,
    name: `placed-${item.id}`,
    onClick,
    onContextMenu,
    onDragEnd,
    onDragMove,
    onDragStart,
    onMouseEnter: (event: Konva.KonvaEventObject<MouseEvent>) => {
      setCursor(event, readOnly ? "pointer" : "move");
      onHover(event);
    },
    onMouseLeave: (event: Konva.KonvaEventObject<MouseEvent>) => {
      setCursor(event, "");
      onHover(null);
    },
    onMouseMove: onHover,
    onTap: onClick,
    x: item.x,
    y: item.y,
  };
}

function itemColor(item: PlacedItem): string {
  return String(item.props.iconColor ?? STROKE_COLORS[item.type]);
}

function ZoneShape({
  onUpdateItem,
  ...props
}: ShapeProps & {
  onUpdateItem: CanvasEditorProps["onUpdateItem"];
}) {
  const { isDark, isHighlighted, isMultiSelected, isSelected, item, readOnly, scale } = props;
  const areaRef = useRef<Konva.Rect>(null);
  const transformerRef = useRef<Konva.Transformer>(null);
  const color = itemColor(item);
  const isResizable = isSelected && !readOnly;
  const labelSize = 12 / scale;
  const isNameInside = scale >= MIN_INSIDE_NAME_SCALE;

  useLayoutEffect(() => {
    if (isResizable && areaRef.current) transformerRef.current?.nodes([areaRef.current]);
  }, [isResizable]);

  const handleTransformEnd = () => {
    const area = areaRef.current;
    if (!area) return;
    const patch = {
      height: Math.max(20, Math.round(area.height() * area.scaleY())),
      width: Math.max(20, Math.round(area.width() * area.scaleX())),
      x: Math.round(item.x + area.x()),
      y: Math.round(item.y + area.y()),
    };
    area.setAttrs({ scaleX: 1, scaleY: 1, x: 0, y: 0 });
    onUpdateItem(item.id, patch);
  };

  return (
    <>
      <Group {...shapeHandlers(props)}>
        <Rect
          cornerRadius={2 / scale}
          fill={hexToRgba(color, isSelected || isHighlighted ? 0.18 : 0.1)}
          height={item.height}
          ref={areaRef}
          stroke={isSelected ? lightenHex(color, 0.2) : isDark ? color : darkenHex(color, 0.15)}
          strokeScaleEnabled={false}
          strokeWidth={isSelected || isMultiSelected ? 2 : 1}
          width={item.width}
        />
        <Text
          ellipsis
          fill={readableHex(color, isDark)}
          fontFamily={FONT}
          fontSize={labelSize}
          fontStyle="600"
          height={labelSize * 1.2}
          listening={false}
          text={item.name}
          width={Math.max(0, item.width - (isNameInside ? 16 / scale : 0))}
          wrap="none"
          x={isNameInside ? 8 / scale : 0}
          y={isNameInside ? 6 / scale : -labelSize * 1.2}
        />
      </Group>
      {isResizable && (
        <Transformer
          anchorFill="#fff"
          anchorSize={10}
          anchorStroke={color}
          borderStroke={color}
          enabledAnchors={["top-left", "top-right", "bottom-left", "bottom-right"]}
          ignoreStroke
          keepRatio={false}
          onTransformEnd={handleTransformEnd}
          ref={transformerRef}
          rotateEnabled={false}
        />
      )}
    </>
  );
}

function DeviceShape({
  onOpenDevice,
  status,
  ...props
}: ShapeProps & {
  onOpenDevice?: (id: string) => void;
  status?: string;
}) {
  const { colors, isHighlighted, isMultiSelected, isSelected, item, scale } = props;
  const color = itemColor(item);
  const tone = status ? deviceStatusStyle(status).tone : null;
  // While monitoring is off, every device would carry the same mark, and the header already says so.
  const glyph = tone && status !== "unmonitored" && STATUS_GLYPH[tone];
  const markerScale = markerScaleAt(scale);
  const iconShape = String(item.props.iconShape ?? DEFAULT_ICON_SHAPES[item.type]);
  const isMarked = isSelected || isMultiSelected;
  const radius = MARKER_RADIUS + (isMarked ? 4 : 0);
  const pulseRef = useRef<Konva.Circle>(null);
  const isPulsing = isHighlighted || glyph === STATUS_GLYPH.critical;

  // A ring spreads from a device that needs attention, or whose event is under the pointer.
  useEffect(() => {
    const ring = pulseRef.current;
    if (!ring || !isPulsing || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = requestAnimationFrame(function step(now) {
      const progress = (now % PULSE_MS) / PULSE_MS;
      ring.setAttrs({ opacity: 0.7 * (1 - progress), radius: MARKER_RADIUS + 18 * progress });
      frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [isPulsing]);

  return (
    <Group
      {...shapeHandlers(props)}
      onDblClick={() => onOpenDevice?.(item.id)}
      scaleX={markerScale / scale}
      scaleY={markerScale / scale}
    >
      {isPulsing && (
        <Circle
          listening={false}
          radius={MARKER_RADIUS + 6}
          ref={pulseRef}
          stroke={isHighlighted ? color : colors.critical}
          strokeWidth={2}
        />
      )}
      {isMarked && <Circle dash={[3, 3]} listening={false} radius={radius + 4} stroke={color} strokeWidth={1.5} />}
      <Circle
        fill={isSelected ? lightenHex(color, 0.2) : color}
        hitStrokeWidth={16}
        radius={radius}
        stroke={darkenHex(color, 0.15)}
        strokeWidth={1}
      />
      <CanvasItemIcon name={isIconShape(iconShape) ? iconShape : DEFAULT_ICON_SHAPES[item.type]} />
      {glyph && (
        <Group listening={false} x={14} y={-14}>
          <Circle fill={colors[tone]} radius={8} stroke={colors.background} strokeWidth={2} />
          <Text
            align="center"
            fill={colors.background}
            fontFamily={FONT}
            fontSize={13}
            fontStyle="bold"
            height={16}
            text={glyph}
            verticalAlign="middle"
            width={16}
            x={-8}
            y={-7}
          />
        </Group>
      )}
    </Group>
  );
}
