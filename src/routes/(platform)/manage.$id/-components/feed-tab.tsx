import { Link } from "@tanstack/react-router";
import {
  ActivityIcon,
  GripVerticalIcon,
  type LucideIcon,
  MonitorCheckIcon,
  RefreshCwIcon,
  VideoIcon,
} from "lucide-react";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ResponsiveGridLayout, useContainerWidth, verticalCompactor } from "react-grid-layout/react";
import { toast } from "sonner";

import { CctvPlayer } from "#/components/cctv-player";
import { SensorReading } from "#/components/sensor-reading";
import { StateMessage } from "#/components/state-message";
import { DeviceStatusBadge } from "#/components/status-indicator";
import { Button } from "#/components/ui/button";
import { Skeleton } from "#/components/ui/skeleton";
import {
  type FacilityFeedData,
  type FeedCctvDevice,
  type FeedSensorDevice,
  getFacilityFeed,
  saveFacilityFeedLayout,
} from "#/lib/functions/facility-feed";
import type { FeedLayouts } from "#/lib/placed-items";
import { getSimulationStream } from "#/lib/simulation/cctv";
import { cn } from "#/lib/utils";

import { feedLayouts } from "../-helpers/feed-layouts";

import "react-grid-layout/css/styles.css";
import "react-resizable/css/styles.css";

const REFRESH_INTERVAL_MS = 30_000;
const SAVE_DELAY_MS = 800;
/** Narrower screens show one column, where there is nothing to arrange. */
const MIN_GRID_WIDTH = 768;
const DRAG_HANDLE = "feed-drag-handle";

interface FacilityFeedTabProps {
  facilityId: string;
  /** Loads the feed again when it changes. */
  refreshCount: number;
}

/** Every camera and sensor of a facility on one wall, arranged by the people who watch it. */
export function FacilityFeedTab({ facilityId, refreshCount }: FacilityFeedTabProps) {
  const [feed, setFeed] = useState<FacilityFeedData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const result = await getFacilityFeed({ data: { facilityId } });
      setError(null);
      // The arrangement on screen may be newer than the one that was just read.
      setFeed((current) => (current ? { ...result, feedLayout: current.feedLayout } : result));
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to load the feed.");
    }
  }, [facilityId]);

  useEffect(() => {
    void Promise.resolve().then(load);
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, REFRESH_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [load, refreshCount]);

  if (!feed) {
    if (!error) return <FeedLoading />;
    return (
      <div className="p-4 sm:p-6">
        <StateMessage
          action={
            <Button onClick={() => void load()} size="sm" variant="outline">
              <RefreshCwIcon data-icon="inline-start" />
              Try Again
            </Button>
          }
          description={error}
          icon={VideoIcon}
          title="Feed Unavailable"
        />
      </div>
    );
  }

  if (feed.cctvDevices.length === 0 && feed.sensorDevices.length === 0) {
    return (
      <div className="p-4 sm:p-6">
        <StateMessage
          action={
            <Button asChild size="sm" variant="outline">
              <Link params={{ id: facilityId }} search={{ mode: "edit" }} to="/facility/$id">
                Edit the Layout
              </Link>
            </Button>
          }
          description="Add cameras and sensors to the map to watch them here."
          icon={MonitorCheckIcon}
          title="No Cameras or Sensors Yet"
        />
      </div>
    );
  }

  return (
    <>
      {error ? (
        <p className="border-b border-warning/30 bg-warning/10 px-4 py-2 text-xs" role="status">
          These readings may be out of date. {error}
        </p>
      ) : null}
      <FeedWall facilityId={facilityId} feed={feed} />
    </>
  );
}

function FeedLoading() {
  return (
    <div aria-label="Loading the feed" className="grid gap-3 p-3 md:grid-cols-2" role="status">
      {Array.from({ length: 4 }, (_, index) => (
        <Skeleton className="aspect-video" key={index} />
      ))}
    </div>
  );
}

function FeedWall({ facilityId, feed }: { facilityId: string; feed: FacilityFeedData }) {
  // `useContainerWidth` measures only a container that exists when it mounts, so this is its own component.
  const { containerRef, mounted, width } = useContainerWidth({ measureBeforeMount: true });
  const { cctvDevices, feedLayout, sensorDevices } = feed;
  // Fresh readings arrive with the same devices, and must not move what someone is arranging.
  const deviceIds = JSON.stringify([cctvDevices.map(({ id }) => id), sensorDevices.map(({ id }) => id)]);
  const layouts = useMemo(() => {
    const [cameraIds, sensorIds] = JSON.parse(deviceIds) as [string[], string[]];
    return feedLayouts(cameraIds, sensorIds, feedLayout);
  }, [deviceIds, feedLayout]);
  const save = useSaveLayouts(facilityId);
  // The grid also reports the arrangement it starts with, which nobody asked to save.
  const isArrangingRef = useRef(false);
  const onArrange = () => {
    isArrangingRef.current = true;
  };

  const isWide = width >= MIN_GRID_WIDTH;
  const cards = [
    ...cctvDevices.map((device) => ({
      card: <CameraCard canArrange={isWide} device={device} />,
      id: device.id,
    })),
    ...sensorDevices.map((device) => ({
      card: <SensorCard canArrange={isWide} device={device} />,
      id: device.id,
    })),
  ];

  return (
    <div className="min-h-full" ref={containerRef}>
      {!mounted ? null : isWide ? (
        <ResponsiveGridLayout
          breakpoints={{ lg: 1200, md: 996, sm: 768 }}
          cols={{ lg: 12, md: 10, sm: 6 }}
          compactor={verticalCompactor}
          dragConfig={{ bounded: false, enabled: true, handle: `.${DRAG_HANDLE}`, threshold: 3 }}
          layouts={layouts}
          margin={[12, 12]}
          onDragStart={onArrange}
          onLayoutChange={(_, changed) => {
            if (isArrangingRef.current) save(changed as FeedLayouts);
          }}
          onResizeStart={onArrange}
          rowHeight={30}
          width={width}
        >
          {cards.map(({ card, id }) => (
            <div key={id}>{card}</div>
          ))}
        </ResponsiveGridLayout>
      ) : (
        <ul className="flex flex-col gap-3 p-3">
          {cards.map(({ card, id }) => (
            <li key={id}>{card}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Saves the arrangement shortly after the last change, and at once when the page is left. */
function useSaveLayouts(facilityId: string) {
  const pendingRef = useRef<{ layouts: FeedLayouts; timer: ReturnType<typeof setTimeout> } | null>(null);

  const flush = useCallback(() => {
    const pending = pendingRef.current;
    if (!pending) return;
    clearTimeout(pending.timer);
    pendingRef.current = null;
    saveFacilityFeedLayout({ data: { facilityId, layouts: pending.layouts } }).catch(() => {
      toast.error("Unable to save the arrangement.", { id: "feed-layout" });
    });
  }, [facilityId]);

  useEffect(() => flush, [flush]);

  return useCallback(
    (layouts: FeedLayouts) => {
      if (pendingRef.current) clearTimeout(pendingRef.current.timer);
      pendingRef.current = { layouts, timer: setTimeout(flush, SAVE_DELAY_MS) };
    },
    [flush],
  );
}

function CameraCard({ canArrange, device }: { canArrange: boolean; device: FeedCctvDevice }) {
  const stream = getSimulationStream(device.simulationStream);
  return (
    <FeedCard canArrange={canArrange} device={device} icon={VideoIcon}>
      <CctvPlayer
        className={canArrange ? "aspect-auto h-full border-0" : "border-0"}
        name={device.name}
        periodSec={stream?.periodSec}
        src={stream?.url}
        variant="full"
      />
    </FeedCard>
  );
}

function SensorCard({ canArrange, device }: { canArrange: boolean; device: FeedSensorDevice }) {
  const { timestamp, value } = device;
  return (
    <FeedCard canArrange={canArrange} device={device} icon={ActivityIcon}>
      <div className="h-full overflow-y-auto p-3">
        <SensorReading
          reading={value === null || timestamp === null ? null : { ...device, timestamp, value }}
          showStatus={false}
          status={device.status}
          threshold={device.threshold}
        />
      </div>
    </FeedCard>
  );
}

function FeedCard({
  canArrange,
  children,
  device,
  icon: Icon,
}: {
  canArrange: boolean;
  children: ReactNode;
  device: FeedCctvDevice | FeedSensorDevice;
  icon: LucideIcon;
}) {
  return (
    <article className="flex h-full min-h-0 flex-col overflow-hidden border bg-card">
      <header
        className={cn(
          "flex min-h-11 shrink-0 items-center gap-2 border-b px-3 py-1.5",
          canArrange && `${DRAG_HANDLE} cursor-grab active:cursor-grabbing`,
        )}
      >
        <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        <Link
          className="group -my-1.5 flex min-h-11 min-w-0 flex-1 flex-col justify-center outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          draggable={false}
          params={{ id: device.id }}
          to="/device/$id"
        >
          <h2 className="truncate text-xs font-medium group-hover:underline">{device.name}</h2>
          {device.zoneName ? <p className="truncate text-xs text-muted-foreground">{device.zoneName}</p> : null}
        </Link>
        <DeviceStatusBadge status={device.status} />
        {canArrange ? <GripVerticalIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" /> : null}
      </header>
      <div className="min-h-0 flex-1">{children}</div>
    </article>
  );
}
