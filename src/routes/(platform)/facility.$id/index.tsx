import { useHotkeys } from "@tanstack/react-hotkeys";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ExternalLinkIcon, MessageCircleIcon, XIcon } from "lucide-react";
import { useTheme } from "next-themes";
import { lazy, type ReactNode, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { ChatAssistant } from "#/components/chat-assistant";
import { LoadFailed } from "#/components/load-failed";
import { Button } from "#/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "#/components/ui/dialog";
import { PlatformTabs } from "#/components/ui/platform-tabs";
import { Popover, PopoverContent, PopoverTrigger } from "#/components/ui/popover";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "#/components/ui/resizable";
import { ScrollArea } from "#/components/ui/scroll-area";
import { Spinner } from "#/components/ui/spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip";
import { useIsMobile } from "#/hooks/use-mobile";
import { useMonitoring } from "#/hooks/use-monitoring";
import { usePageTitle } from "#/hooks/use-page-title";
import { formatCount } from "#/lib/format";
import { deleteFacility, duplicateFacility, loadFacility, saveFacility } from "#/lib/functions/facility";
import { getFacilitySettings, saveFacilitySettings } from "#/lib/functions/facility-settings";
import { clearFacilityEvents } from "#/lib/functions/monitoring";
import type { JsonObject } from "#/lib/json";
import { createFacilityLayoutDocument, parseImportedFacilityLayout, readLayoutImage } from "#/lib/layouts";
import { DEFAULT_FACILITY_SETTINGS, type FacilitySettings } from "#/lib/monitoring/event-types";
import { isMonitored } from "#/lib/monitoring/health";
import { groupIncidents, type Incident } from "#/lib/monitoring/incidents";
import {
  deselectRemoved,
  findEvent,
  type MonitoringSelection,
  selectedItemId as getSelectedItemId,
  selectItem,
} from "#/lib/monitoring/selection";
import {
  DEFAULT_PROPS,
  DEFAULT_SIZES,
  fromSnapshot,
  type LayerMove,
  type PlacedItem,
  type PlacedItemType,
  recomputeZoneLinks,
  reorderItem,
  toCanvasData,
  toDevicePayloads,
  toZonePayloads,
} from "#/lib/placed-items";
import { pageHead } from "#/lib/seo";
import { cn } from "#/lib/utils";

import { CanvasEditor } from "./-components/canvas-editor";
import { ComponentPalette } from "./-components/component-palette";
import { DeviceList } from "./-components/device-list";
import { EventsPanel } from "./-components/events-panel";
import { FacilityHeader } from "./-components/facility-header";
import { FacilityHoverCard } from "./-components/facility-hover-card";
import { FacilityLogsDialog } from "./-components/facility-logs-dialog";
import { FacilitySettingsDialog } from "./-components/facility-settings-dialog";
import { MonitoringDetailsPanel } from "./-components/monitoring-details-panel";
import { PropertiesPanel } from "./-components/properties-panel";
import type { CanvasEditorHandle } from "./-helpers/types";
import { useFacilityEvents } from "./-helpers/use-facility-events";
import { useLayoutEditor } from "./-helpers/use-layout-editor";
import { layoutBounds } from "./-helpers/viewport";

const Facility3DView = lazy(() =>
  import("./-components/facility-3d-view").then((module) => ({ default: module.Facility3DView })),
);

interface FacilitySearch {
  /** An event to open first. */
  event?: string;
  mode?: "edit";
  view?: "2d" | "3d";
}

export const Route = createFileRoute("/(platform)/facility/$id/")({
  component: Page,
  head: () => pageHead("Facility"),
  validateSearch: (search: Record<string, unknown>): FacilitySearch => ({
    ...(typeof search.event === "string" && search.event ? { event: search.event } : {}),
    ...(search.mode === "edit" ? { mode: "edit" as const } : {}),
    ...(search.view === "3d" ? { view: "3d" as const } : {}),
  }),
});

const AUTOSAVE_DELAY_MS = 2_000;
const AUTOSAVE_RETRY_DELAY_MS = 30_000;
const MAX_SHOWN_EVENTS = 200;
/** The panel that slides over the map to show what is selected. */
const DETAILS_WIDTH = 340;
/** What a floor plan is drawn on when the map is hidden or empty. */
const DEFAULT_CANVAS = { height: 700, width: 1000 };

type Pane = "components" | "details" | "devices" | "events" | "map";

const MONITORING_PANES = [
  { id: "events", label: "Events" },
  { id: "devices", label: "Devices" },
  { id: "map", label: "Map" },
  { id: "details", label: "Details" },
] as const satisfies { id: Pane; label: string }[];
const EDIT_PANES = [
  { id: "components", label: "Components" },
  { id: "map", label: "Map" },
  { id: "details", label: "Properties" },
] as const satisfies { id: Pane; label: string }[];

function Page() {
  const { id } = Route.useParams();
  // The key drops one facility's layout, undo history, and pending saves before another is shown.
  return <FacilityPage facilityId={id} key={id} />;
}

function FacilityPage({ facilityId }: { facilityId: string }) {
  const navigate = Route.useNavigate();
  const { event: linkedEventId, mode, view = "2d" } = Route.useSearch();
  const isMobile = useIsMobile();
  const { resolvedTheme } = useTheme();
  const isEditing = mode === "edit";

  const [name, setName] = useState("");
  const [settings, setSettings] = useState<FacilitySettings>(DEFAULT_FACILITY_SETTINGS);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);

  const layout = useLayoutEditor();
  const { edit, isDirty, items, itemsRef, load: loadLayout, markSaved } = layout;
  const monitoring = useMonitoring(facilityId);
  const { refresh: refreshMonitoring } = monitoring;
  const {
    allEvents,
    clear,
    events,
    isLoading: isLoadingEvents,
    refresh,
    setStatuses,
    statuses,
  } = useFacilityEvents(facilityId, {
    isEnabled: !isLoading && !loadError,
    onAccessRemoved: () => {
      toast.error("You no longer have access to this facility.");
      void navigate({ to: "/dashboard" });
    },
  });

  const [isSaving, setIsSaving] = useState(false);
  const [autosaveDelay, setAutosaveDelay] = useState(AUTOSAVE_DELAY_MS);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());

  const [selection, setSelection] = useState<MonitoringSelection>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [hovered, setHovered] = useState<{ id: string; x: number; y: number } | null>(null);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [pane, setPane] = useState<Pane>("events");

  const [openDialog, setOpenDialog] = useState<"chat" | "edit" | "import" | "logs" | "settings" | null>(null);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [isDuplicating, setIsDuplicating] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<CanvasEditorHandle>(null);

  // ── Loading ──────────────────────────────────────────────────────────────

  useEffect(() => {
    let isCanceled = false;
    (async () => {
      setIsLoading(true);
      setLoadError(null);
      try {
        const [snapshot, saved] = await Promise.all([
          loadFacility({ data: { id: facilityId } }),
          getFacilitySettings({ data: { facilityId } }),
        ]);
        if (isCanceled) return;
        setName(snapshot.name);
        setSettings(saved);
        setStatuses(snapshot.deviceStatuses);
        // An empty map says what to do first, so phones open on it.
        if (snapshot.zones.length + snapshot.devices.length === 0) setPane("map");
        loadLayout(recomputeZoneLinks(fromSnapshot(snapshot.canvasData, snapshot.zones, snapshot.devices)));
      } catch (error) {
        if (!isCanceled) setLoadError(error instanceof Error ? error.message : "Unable to load the facility.");
      } finally {
        if (!isCanceled) setIsLoading(false);
      }
    })();
    return () => {
      isCanceled = true;
    };
  }, [facilityId, loadAttempt, loadLayout, setStatuses]);

  usePageTitle(name);

  // ── Events ───────────────────────────────────────────────────────────────

  const itemsById = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);
  const deviceNames = useMemo(() => new Map(items.map((item) => [item.id, item.name || item.type])), [items]);
  const incidents = useMemo<Incident[]>(
    () =>
      groupIncidents(
        events.map((event) => {
          const device = event.deviceId ? itemsById.get(event.deviceId) : undefined;
          return {
            ...event,
            deviceName: device?.name || device?.type || (event.deviceId ? "Removed Device" : "Facility"),
            deviceType: device?.type ?? "Facility",
            zoneName: device?.zoneId ? itemsById.get(device.zoneId)?.name : undefined,
          };
        }),
      ),
    [events, itemsById],
  );

  const selectedEvent = selection?.kind === "event" ? findEvent(incidents, selection.eventId) : undefined;
  const shownSelection: MonitoringSelection = selectedEvent ? { eventId: selectedEvent.id, kind: "event" } : selection;
  const selectedId = getSelectedItemId(selection) ?? (isEditing ? null : (selectedEvent?.deviceId ?? null));

  const showDetails = useCallback((next: MonitoringSelection) => {
    setSelection(next);
    if (next) setPane("details");
  }, []);
  const selectEvent = useCallback((eventId: string) => showDetails({ eventId, kind: "event" }), [showDetails]);

  /** Selects a device or zone from a list, which takes phones to its details. */
  const openItem = useCallback(
    (id: string) => {
      setSelectedIds(new Set([id]));
      showDetails(selectItem(itemsRef.current.find((item) => item.id === id)));
    },
    [itemsRef, showDetails],
  );

  /** Selects a device or zone on the map. A phone stays on the map while its layout is edited. */
  const selectOnMap = (id: string | null) => {
    const next = selectItem(items.find((item) => item.id === id));
    if (isEditing) setSelection(next);
    else showDetails(next);
  };

  // A link from a list of alerts opens its event once the events are here.
  useEffect(() => {
    if (!linkedEventId || isLoadingEvents) return;
    if (findEvent(incidents, linkedEventId)) selectEvent(linkedEventId);
    else toast.info("This event is not among the latest ones. Search for it in Logs.");
    void navigate({ replace: true, search: ({ event: _, ...rest }) => rest });
  }, [incidents, isLoadingEvents, linkedEventId, navigate, selectEvent]);

  // Someone else may start or stop monitoring, which arrives here as an event.
  const latestMonitoringEventId = events.find((event) => event.type.startsWith("monitoring:"))?.id;
  useEffect(() => {
    if (latestMonitoringEventId) void refreshMonitoring();
  }, [latestMonitoringEventId, refreshMonitoring]);

  const clearEvents = async () => {
    try {
      await clearFacilityEvents({ data: { facilityId } });
      clear();
      setSelection((current) => (current?.kind === "event" ? null : current));
      toast.success("Events cleared.");
    } catch {
      toast.error("Unable to clear the events. Please try again.");
    }
  };

  // ── Layout edits ─────────────────────────────────────────────────────────

  const addItem = (type: PlacedItemType, center: { x: number; y: number }) => {
    if (isLoading) return;
    const size = DEFAULT_SIZES[type];
    // A zone is placed by its corner, and a device by its center.
    const offset = type === "Zone" ? { x: size.width / 2, y: size.height / 2 } : { x: 0, y: 0 };
    const item: PlacedItem = {
      ...size,
      id: crypto.randomUUID(),
      name: type,
      notes: "",
      props: { ...DEFAULT_PROPS[type] },
      status: "unknown",
      type,
      x: Math.round(center.x - offset.x),
      y: Math.round(center.y - offset.y),
      zoneId: null,
    };
    edit((current) => recomputeZoneLinks([...current, item]));
    setSelectedIds(new Set([item.id]));
    setSelection(selectItem(item));
    // Shows phones what was added, which the list they add it from does not.
    setPane("map");
  };

  const updateLayout = useCallback(
    (id: string, patch: Partial<Pick<PlacedItem, "height" | "width" | "x" | "y">>) =>
      edit((current) => recomputeZoneLinks(current.map((item) => (item.id === id ? { ...item, ...patch } : item)))),
    [edit],
  );

  const moveItems = useCallback(
    (positions: Map<string, { x: number; y: number }>) =>
      edit((current) => recomputeZoneLinks(current.map((item) => ({ ...item, ...positions.get(item.id) })))),
    [edit],
  );

  const updateItem = useCallback(
    (id: string, data: Partial<Pick<PlacedItem, "name" | "notes"> & { props: JsonObject }>) =>
      edit(
        (current) =>
          current.map((item) =>
            item.id === id ? { ...item, ...data, props: { ...item.props, ...data.props } } : item,
          ),
        `${id}:${Object.keys(data.props ?? data).join()}`,
      ),
    [edit],
  );

  const deleteItems = useCallback(
    (ids: string[]) => {
      const removed = new Set(ids);
      if (removed.size === 0) return;
      edit((current) => recomputeZoneLinks(current.filter((item) => !removed.has(item.id))));
      setSelection((current) => deselectRemoved(current, removed));
      setSelectedIds(new Set());
      setHovered(null);
    },
    [edit],
  );

  const reorder = (id: string, move: LayerMove) => edit((current) => reorderItem(current, id, move));

  // ── Saving ───────────────────────────────────────────────────────────────

  // Saves run one after another, so an older layout never lands on top of a newer one.
  const saveLayout = useCallback(
    (nextName: string) => {
      const save = async () => {
        const saved = itemsRef.current;
        await saveFacility({
          data: {
            canvasData: toCanvasData(saved),
            devices: toDevicePayloads(facilityId, saved),
            facilityId,
            name: nextName,
            zones: toZonePayloads(facilityId, saved),
          },
        });
        markSaved(saved);
      };
      saveQueueRef.current = saveQueueRef.current.then(save, save);
      return saveQueueRef.current;
    },
    [facilityId, itemsRef, markSaved],
  );

  const save = useCallback(
    async ({ silent = false } = {}) => {
      if (isLoading || loadError) return;
      setIsSaving(true);
      try {
        await saveLayout(name);
        setAutosaveDelay(AUTOSAVE_DELAY_MS);
        toast.dismiss("facility-save");
        if (!silent) toast.success("Facility saved.");
      } catch {
        setAutosaveDelay(AUTOSAVE_RETRY_DELAY_MS);
        toast.error("Unable to save the facility. Facilix will keep trying while this page is open.", {
          id: "facility-save",
        });
      } finally {
        setIsSaving(false);
      }
    },
    [isLoading, loadError, name, saveLayout],
  );

  useEffect(() => {
    if (!isDirty || isSaving) return;
    const timer = setTimeout(() => void save({ silent: true }), autosaveDelay);
    return () => clearTimeout(timer);
  }, [autosaveDelay, isDirty, isSaving, save]);

  // Leaving the page, or closing the tab, must not lose the last edits.
  const pendingSaveRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    pendingSaveRef.current = isDirty ? () => void saveLayout(name).catch(() => {}) : null;
  }, [isDirty, name, saveLayout]);
  useEffect(() => () => pendingSaveRef.current?.(), []);
  useEffect(() => {
    if (!isDirty) return;
    const handler = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [isDirty]);

  /** A field saves what was typed when it loses focus, which a shortcut does not cause by itself. */
  const saveNow = () => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    void save();
  };

  const saveSettings = async (nextName: string, nextSettings: FacilitySettings) => {
    setIsSaving(true);
    try {
      await Promise.all([saveLayout(nextName), saveFacilitySettings({ data: { facilityId, settings: nextSettings } })]);
      setName(nextName);
      setSettings(nextSettings);
      refresh();
      toast.success("Settings saved.");
      return true;
    } catch {
      toast.error("Unable to save the settings. Please try again.");
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  // ── Facility actions ─────────────────────────────────────────────────────

  const removeFacility = async () => {
    try {
      await deleteFacility({ data: { id: facilityId } });
      // Nothing is left to save.
      pendingSaveRef.current = null;
      toast.success("Facility deleted.");
      await navigate({ to: "/dashboard" });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to delete the facility. Please try again.");
    }
  };

  const duplicate = async () => {
    setIsDuplicating(true);
    try {
      if (isDirty) await saveLayout(name);
      const copy = await duplicateFacility({ data: { id: facilityId } });
      toast.success(`Duplicated as "${copy.name}".`);
      await navigate({ params: { id: copy.id }, search: { mode: "edit" }, to: "/facility/$id" });
    } catch {
      toast.error("Unable to duplicate the facility. Please try again.");
    } finally {
      setIsDuplicating(false);
    }
  };

  const exportLayout = () => {
    const bounds = layoutBounds(items);
    const layoutDocument = createFacilityLayoutDocument(name, items, {
      height: bounds ? bounds.y + bounds.height : 0,
      width: bounds ? bounds.x + bounds.width : 0,
    });
    const url = URL.createObjectURL(
      new Blob([`${JSON.stringify(layoutDocument, null, 2)}\n`], { type: "application/json" }),
    );
    const link = document.createElement("a");
    const slug = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    link.href = url;
    link.download = `${slug || "facility"}-layout.json`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success("Layout exported.");
  };

  const importLayout = async (file: File) => {
    setIsImporting(true);
    try {
      const isJson = file.type === "application/json" || file.name.endsWith(".json");
      const area = mapRef.current?.getBoundingClientRect();
      const imported = isJson
        ? parseImportedFacilityLayout(JSON.parse(await file.text()), itemsRef.current)
        : await readLayoutImage(file, {
            height: Math.round(area?.height || DEFAULT_CANVAS.height),
            width: Math.round(area?.width || DEFAULT_CANVAS.width),
          });
      edit(() => imported);
      setSelection(null);
      setSelectedIds(new Set());
      setPane("map");
      canvasRef.current?.fit(imported);
      toast.success(`Imported ${formatCount(imported.length, "item")}.`, {
        description: "Check the result. Undo brings back the previous layout.",
      });
    } catch (error) {
      toast.error(
        error instanceof SyntaxError
          ? "This file is not a Facilix layout."
          : error instanceof Error
            ? error.message
            : "Unable to import the layout.",
      );
    } finally {
      setIsImporting(false);
    }
  };

  // ── Modes ────────────────────────────────────────────────────────────────

  const startMonitoring = () => {
    if (!items.some(({ type }) => isMonitored(type))) {
      toast.error("Add a camera or sensor before you start monitoring.", {
        description: "Edit the layout to place one.",
      });
      return;
    }
    const unready = items.find(({ props, type }) => {
      if (type !== "CCTV") return false;
      return (props.videoSource ?? "simulation") === "simulation" ? !props.simulationStream : !props.streamUrl;
    });
    if (unready) {
      toast.error(`Choose a video feed for "${unready.name}" before you start monitoring.`, {
        description: "Edit the layout and select the camera.",
      });
      return;
    }
    void monitoring.change("start");
  };

  const enterEdit = () => {
    setSelection((current) => (current?.kind === "event" ? null : current));
    setSelectedIds(new Set(selectedId && selection?.kind !== "event" ? [selectedId] : []));
    setPane("map");
    void navigate({ replace: true, search: { mode: "edit" } });
  };

  const toggleEdit = () => {
    if (!isEditing) {
      if (monitoring.status === "running" || monitoring.status === "starting") setOpenDialog("edit");
      else enterEdit();
      return;
    }
    if (isDirty) void save({ silent: true }).then(refresh);
    setSelectedIds(new Set());
    if (pane === "components") setPane("devices");
    void navigate({ replace: true, search: {} });
  };

  useHotkeys([
    { callback: layout.undo, hotkey: "Mod+Z", options: { enabled: isEditing && layout.canUndo, ignoreInputs: true } },
    { callback: layout.redo, hotkey: "Mod+Y", options: { enabled: isEditing && layout.canRedo, ignoreInputs: true } },
    {
      callback: layout.redo,
      hotkey: "Mod+Shift+Z",
      options: { enabled: isEditing && layout.canRedo, ignoreInputs: true },
    },
    { callback: saveNow, hotkey: "Mod+S", options: { enabled: isEditing } },
    {
      callback: () => showDetails(null),
      hotkey: "Escape",
      options: { enabled: !isEditing && selection !== null && openDialog === null && !isChatOpen, ignoreInputs: true },
    },
  ]);

  if (loadError) {
    return (
      <LoadFailed
        message={loadError}
        onRetry={() => setLoadAttempt((attempt) => attempt + 1)}
        title="Facility Unavailable"
      />
    );
  }

  if (isLoading) {
    return (
      <main className="flex h-dvh flex-col items-center justify-center gap-3 text-sm text-muted-foreground">
        <Spinner className="size-6" />
        Loading the facility…
      </main>
    );
  }

  // ── Panes ────────────────────────────────────────────────────────────────

  const hoveredItem = hovered ? itemsById.get(hovered.id) : undefined;
  const hoverItem = (id: string | null) => setHovered((current) => (id ? { x: 0, y: 0, ...current, id } : null));
  const hoverMove = (x: number, y: number) => setHovered((current) => current && { ...current, x, y });

  const isDetailsOpen = !isEditing && !isMobile && shownSelection !== null;

  const map = (
    <div className="relative size-full" ref={mapRef}>
      {!isEditing && view === "3d" ? (
        <Suspense
          fallback={
            <div className="flex size-full items-center justify-center">
              <Spinner className="size-6" />
            </div>
          }
        >
          <div className="size-full" style={{ paddingRight: isDetailsOpen ? DETAILS_WIDTH : 0 }}>
            <Facility3DView
              isDark={resolvedTheme === "dark"}
              onHoverItem={hoverItem}
              onHoverMove={hoverMove}
              onSelectItem={selectOnMap}
              placedItems={items}
              selectedItemId={selectedId}
            />
          </div>
        </Suspense>
      ) : (
        <CanvasEditor
          highlightedItemId={highlightedId}
          insetRight={isDetailsOpen ? DETAILS_WIDTH : 0}
          onAddItem={addItem}
          onDeleteItems={deleteItems}
          onEditLayout={toggleEdit}
          onHoverItem={hoverItem}
          onHoverMove={hoverMove}
          onMoveItems={moveItems}
          onOpenDevice={isEditing ? undefined : (id) => void navigate({ params: { id }, to: "/device/$id" })}
          onReorderItem={reorder}
          onSelectItem={selectOnMap}
          onSelectItems={setSelectedIds}
          onUpdateItem={updateLayout}
          placedItems={items}
          readOnly={!isEditing}
          ref={canvasRef}
          selectedItemId={selectedId}
          selectedItemIds={selectedIds}
          statuses={isEditing ? undefined : statuses}
        />
      )}
      {items.length > 0 && !(isMobile && !isEditing) ? (
        // The drawing cannot be reached with a keyboard, so its items open as a list over it once one has the focus.
        <div className="absolute top-3 left-3 z-30">
          <div className="sr-only focus-within:not-sr-only">
            <div className="max-h-80 w-72 overflow-y-auto border bg-popover shadow-md">
              <DeviceList
                items={items}
                onSelect={openItem}
                selectedId={selectedId}
                statuses={isEditing ? undefined : statuses}
              />
            </div>
          </div>
        </div>
      ) : null}
      {isImporting ? (
        <div
          className="absolute inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-background/90 text-sm text-muted-foreground"
          role="status"
        >
          <Spinner aria-hidden className="size-6" />
          Building the layout…
        </div>
      ) : null}
      {hovered && hoveredItem && !isMobile ? (
        <FacilityHoverCard
          containerRef={mapRef}
          item={hoveredItem}
          items={items}
          status={isEditing ? undefined : (statuses[hoveredItem.id] ?? "unknown")}
          x={hovered.x}
          y={hovered.y}
        />
      ) : null}
    </div>
  );

  const eventList = (
    <EventsPanel
      events={incidents.slice(0, MAX_SHOWN_EVENTS)}
      isLoading={isLoadingEvents}
      onHoverDevice={setHighlightedId}
      onSelectDevice={openItem}
      onSelectEvent={selectEvent}
      selection={shownSelection}
    />
  );
  const deviceList = (
    <ScrollArea className="h-full">
      <DeviceList items={items} onSelect={openItem} selectedId={selectedId} statuses={statuses} />
    </ScrollArea>
  );
  const palette = (
    <ComponentPalette onAddItem={(type) => addItem(type, canvasRef.current?.getCenter() ?? { x: 0, y: 0 })} />
  );
  const details = isEditing ? (
    <PropertiesPanel
      onDeleteItem={(id) => deleteItems([id])}
      onUpdateItem={updateItem}
      onUpdateLayout={updateLayout}
      placedItems={items}
      selectedItemId={selectedId}
    />
  ) : (
    <MonitoringDetailsPanel
      events={incidents}
      facilityId={facilityId}
      items={items}
      onSelectDevice={openItem}
      onSelectEvent={selectEvent}
      selection={shownSelection}
      statuses={statuses}
    />
  );
  const panes: Record<Pane, ReactNode> = {
    components: palette,
    details,
    devices: deviceList,
    events: eventList,
    map,
  };
  const activePanes = isEditing ? EDIT_PANES : MONITORING_PANES;
  const activePane = activePanes.some(({ id }) => id === pane) ? pane : activePanes[0].id;

  return (
    <main className="flex h-dvh w-full flex-col overflow-hidden [view-transition-name:content]">
      <input
        accept="image/jpeg,image/png,image/webp,.json"
        aria-label="Layout file or floor plan image"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          if (items.length === 0) {
            void importLayout(file);
            return;
          }
          setImportFile(file);
          setOpenDialog("import");
        }}
        ref={fileInputRef}
        type="file"
      />
      <FacilityHeader
        canDelete={Boolean(selectedId) || selectedIds.size > 0}
        canRedo={layout.canRedo}
        canReorder={Boolean(selectedId)}
        canUndo={layout.canUndo}
        chat={
          <Popover onOpenChange={setIsChatOpen} open={isChatOpen}>
            <Tooltip>
              <TooltipTrigger asChild>
                <PopoverTrigger asChild>
                  <Button aria-label="Chat" size="icon-sm" variant="ghost">
                    <MessageCircleIcon />
                  </Button>
                </PopoverTrigger>
              </TooltipTrigger>
              <TooltipContent>Chat</TooltipContent>
            </Tooltip>
            <PopoverContent
              align="end"
              className="h-[min(38rem,calc(100dvh-5rem-var(--concept-notice-height)))] w-[min(28rem,calc(100vw-2rem))] overflow-hidden p-0 data-[state=closed]:hidden"
              forceMount
              sideOffset={8}
            >
              <ChatAssistant
                facilityId={facilityId}
                onClose={() => setIsChatOpen(false)}
                onExpand={() => {
                  setIsChatOpen(false);
                  setOpenDialog("chat");
                }}
              />
            </PopoverContent>
          </Popover>
        }
        editMode={isEditing ? "edit" : "monitoring"}
        facilityId={facilityId}
        isDirty={isDirty}
        isDuplicating={isDuplicating}
        isImporting={isImporting}
        isMobile={isMobile}
        isMonitoringBusy={monitoring.isBusy}
        isSaving={isSaving}
        monitoringStatus={monitoring.status}
        name={name}
        onChangeView={(next) => {
          setPane("map");
          void navigate({ replace: true, search: next === "3d" ? { view: "3d" } : {} });
        }}
        onDelete={() => deleteItems(selectedIds.size > 0 ? [...selectedIds] : selectedId ? [selectedId] : [])}
        onDuplicate={() => void duplicate()}
        onExport={exportLayout}
        onImport={() => fileInputRef.current?.click()}
        onOpenChat={() => setOpenDialog("chat")}
        onOpenLogs={() => setOpenDialog("logs")}
        onOpenSettings={() => setOpenDialog("settings")}
        onRedo={layout.redo}
        onReorder={(move) => selectedId && reorder(selectedId, move)}
        onSave={() => void save()}
        onToggleEdit={toggleEdit}
        onToggleMonitoring={() =>
          monitoring.status === "running" ? void monitoring.change("stop") : startMonitoring()
        }
        onUndo={layout.undo}
        view={view}
      />

      {isMobile ? (
        <>
          <PlatformTabs
            activeTab={activePane}
            className="*:flex-1 *:justify-center"
            label="Facility sections"
            onChange={(id: Pane) => setPane(id)}
            tabs={activePanes}
          />
          {/* Every pane stays mounted, so the map keeps its position and the lists keep theirs. */}
          {activePanes.map(({ id, label }) => (
            <section aria-label={label} className={cn("min-h-0 flex-1", id !== activePane && "hidden")} key={id}>
              {panes[id]}
            </section>
          ))}
        </>
      ) : (
        <ResizablePanelGroup className="min-h-0 flex-1" orientation="horizontal">
          <ResizablePanel defaultSize="22%" id="list" minSize={240}>
            {isEditing ? palette : eventList}
          </ResizablePanel>
          <ResizableHandle className="after:w-2" />
          <ResizablePanel id="map" minSize={280}>
            <div className="relative size-full overflow-hidden">
              {map}
              {isDetailsOpen ? (
                <aside
                  aria-label="Details"
                  className="absolute inset-y-0 right-0 z-20 animate-in border-l bg-background duration-200 ease-out fade-in slide-in-from-right-12"
                  style={{ width: DETAILS_WIDTH }}
                >
                  {details}
                  <Button
                    aria-label="Close Details"
                    className="absolute top-2 right-3 bg-background"
                    onClick={() => showDetails(null)}
                    size="icon-sm"
                    variant="ghost"
                  >
                    <XIcon />
                  </Button>
                </aside>
              ) : null}
            </div>
          </ResizablePanel>
          {isEditing ? (
            <>
              <ResizableHandle className="after:w-2" />
              <ResizablePanel defaultSize="22%" id="properties" minSize={240}>
                {details}
              </ResizablePanel>
            </>
          ) : null}
        </ResizablePanelGroup>
      )}

      <FacilitySettingsDialog
        facilityId={facilityId}
        isMonitoring={monitoring.status !== "stopped" && monitoring.status !== "error"}
        name={name}
        onDelete={removeFacility}
        onOpenChange={(isOpen) => setOpenDialog(isOpen ? "settings" : null)}
        onSave={saveSettings}
        open={openDialog === "settings"}
        settings={settings}
      />

      <FacilityLogsDialog
        deviceNames={deviceNames}
        events={allEvents}
        facilityId={facilityId}
        onClearLogs={clearEvents}
        onOpenChange={(isOpen) => setOpenDialog(isOpen ? "logs" : null)}
        open={openDialog === "logs"}
      />

      <Dialog onOpenChange={(isOpen) => setOpenDialog(isOpen ? "chat" : null)} open={openDialog === "chat"}>
        <DialogContent
          className="flex h-[calc(100dvh-2rem-var(--concept-notice-height))] flex-col gap-0 overflow-hidden p-0 sm:max-w-4xl"
          showCloseButton={false}
        >
          <DialogHeader className="h-12 shrink-0 flex-row items-center gap-1 border-b pr-2 pl-4">
            <DialogTitle className="min-w-0 flex-1 truncate">Chat</DialogTitle>
            <Button asChild size="icon" variant="ghost">
              <Link aria-label="Open in Manage" params={{ id: facilityId }} search={{ tab: "chat" }} to="/manage/$id">
                <ExternalLinkIcon />
              </Link>
            </Button>
            <Button aria-label="Close" onClick={() => setOpenDialog(null)} size="icon" variant="ghost">
              <XIcon />
            </Button>
          </DialogHeader>
          <ChatAssistant facilityId={facilityId} hideHeader />
        </DialogContent>
      </Dialog>

      <ChoiceDialog
        confirmLabel="Stop and Edit"
        description="The layout and devices cannot change while they are monitored. No events are recorded until you start monitoring again."
        onConfirm={async () => {
          setOpenDialog(null);
          if (await monitoring.change("stop")) enterEdit();
        }}
        onOpenChange={(isOpen) => setOpenDialog(isOpen ? "edit" : null)}
        open={openDialog === "edit"}
        title="Stop Monitoring to Edit?"
      />
      <ChoiceDialog
        confirmLabel="Replace Layout"
        description={`The import replaces the ${formatCount(items.length, "item")} on this map. Undo brings them back.`}
        onConfirm={() => {
          setOpenDialog(null);
          if (importFile) void importLayout(importFile);
          setImportFile(null);
        }}
        onOpenChange={(isOpen) => setOpenDialog(isOpen ? "import" : null)}
        open={openDialog === "import"}
        title="Replace This Layout?"
      />
    </main>
  );
}

/** Asks before a step that interrupts work but can be undone. `ConfirmDialog` is for the ones that cannot. */
function ChoiceDialog({
  confirmLabel,
  description,
  onConfirm,
  onOpenChange,
  open,
  title,
}: {
  confirmLabel: string;
  description: string;
  onConfirm: () => void;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  title: string;
}) {
  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button onClick={() => onOpenChange(false)} variant="outline">
            Cancel
          </Button>
          <Button onClick={onConfirm}>{confirmLabel}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
