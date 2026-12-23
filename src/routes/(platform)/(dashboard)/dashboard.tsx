"use client";

import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Building2Icon, Loader2Icon, PlusIcon } from "lucide-react";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";

import {
  deviceStatusStyle,
  FACILITY_STATUS,
  MONITORING_STATUS,
  StatusBadge,
  StatusIcon,
  TONE_COLOR,
} from "#/components/status-indicator";
import { Button } from "#/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "#/components/ui/card";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "#/components/ui/empty";
import { Field, FieldDescription, FieldLabel } from "#/components/ui/field";
import { Input } from "#/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "#/components/ui/sheet";
import { Skeleton } from "#/components/ui/skeleton";
import { hasAdminRole, useSession } from "#/lib/auth/client";
import { formatCount } from "#/lib/format";
import { type FacilityAnalytics, getFacilityAnalytics } from "#/lib/functions/analytics";
import { createFacility, type FacilityRow, getFacilities } from "#/lib/functions/facility";
import { generateFacilityLayoutFromFile } from "#/lib/functions/facility-layout";
import { getMonitoringStatuses } from "#/lib/functions/server";
import { MAX_FACILITY_NAME_LENGTH } from "#/lib/layouts";
import type { MonitoringStatus } from "#/lib/monitoring/types";
import { getShowAllFacilitiesPreference } from "#/lib/preferences";
import type { CanvasItemLayout, CanvasLayoutData, PlacedItem } from "#/routes/(platform)/facility.$id/-helpers/types";

import { PlatformPageHeader } from "./-components/platform-page-header";
import { countEvents, PortfolioError } from "./-components/portfolio-dashboard-shared";

export const Route = createFileRoute("/(platform)/(dashboard)/dashboard")({
  component: Page,
  head: () => ({ meta: [{ title: "Facilities | Facilix" }] }),
});

/** The server keeps the same limit. */

const subscribeToHydration = () => () => {};
const getHydratedSnapshot = () => true;
const getServerSnapshot = () => false;

function isZoneLayout(item: CanvasItemLayout) {
  return item.width > 48 || item.height > 48;
}

function FacilityLayoutPreview({ analytics, data }: { analytics?: FacilityAnalytics; data: CanvasLayoutData }) {
  const items = data?.items ?? [];
  const deviceStatuses = new Map(analytics?.devices.map((device) => [device.id, device.status]));

  if (items.length === 0) {
    return (
      <div className="flex h-40 items-center justify-center border-b bg-muted/40 text-xs text-muted-foreground">
        Nothing placed yet
      </div>
    );
  }

  const bounds = items.reduce(
    (result, item) => {
      const zone = isZoneLayout(item);
      const left = zone ? item.x : item.x - item.width / 2;
      const top = zone ? item.y : item.y - item.height / 2;
      return {
        minX: Math.min(result.minX, left),
        minY: Math.min(result.minY, top),
        maxX: Math.max(result.maxX, left + item.width),
        maxY: Math.max(result.maxY, top + item.height),
      };
    },
    { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity },
  );
  const padding = Math.max(16, Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY) * 0.08);
  const viewBox = `${bounds.minX - padding} ${bounds.minY - padding} ${bounds.maxX - bounds.minX + padding * 2} ${bounds.maxY - bounds.minY + padding * 2}`;

  return (
    <div className="relative h-40 overflow-hidden border-b bg-muted/40">
      <svg aria-hidden="true" className="relative size-full p-3" preserveAspectRatio="xMidYMid meet" viewBox={viewBox}>
        {items.map((item) => {
          if (isZoneLayout(item)) {
            return (
              <rect
                className="fill-muted-foreground/10 stroke-muted-foreground/50"
                height={item.height}
                key={item.id}
                rx={2}
                strokeWidth={2}
                vectorEffect="non-scaling-stroke"
                width={item.width}
                x={item.x}
                y={item.y}
              />
            );
          }

          return (
            <circle
              className="stroke-background"
              cx={item.x}
              cy={item.y}
              fill={TONE_COLOR[deviceStatusStyle(deviceStatuses.get(item.id) ?? "unknown").tone]}
              key={item.id}
              r={Math.max(4, item.width / 2)}
              strokeWidth={2}
              vectorEffect="non-scaling-stroke"
            />
          );
        })}
      </svg>
    </div>
  );
}

function Page() {
  const { data: session, isPending: isSessionPending } = useSession();
  const isAdmin = hasAdminRole(session?.user);
  const userId = session?.user.id;
  const [facilities, setFacilities] = useState<FacilityRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const [newFacilityName, setNewFacilityName] = useState("");
  const [newFacilityLayoutImage, setNewFacilityLayoutImage] = useState<File | null>(null);
  const isHydrated = useSyncExternalStore(subscribeToHydration, getHydratedSnapshot, getServerSnapshot);
  const showAllFacilities = isHydrated && isAdmin && userId ? getShowAllFacilitiesPreference(userId) : false;
  const [analytics, setAnalytics] = useState<Record<string, FacilityAnalytics>>({});
  const navigate = useNavigate();
  const [statuses, setStatuses] = useState<Record<string, MonitoringStatus>>({});
  const isPreferenceLoaded = isHydrated && !isSessionPending && (!isAdmin || Boolean(userId));

  const fetchFacilities = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await getFacilities({ data: { includeAll: isAdmin && showAllFacilities } });
      const facilities = data as FacilityRow[];
      setFacilities(facilities);

      // Each card fills in its own condition, so one slow facility never holds up the list.
      for (const { id } of facilities) {
        getFacilityAnalytics({ data: { facilityId: id } })
          .then((result) => setAnalytics((current) => ({ ...current, [id]: result as FacilityAnalytics })))
          .catch(() => {});
      }

      const ids = facilities.map((f) => f.id);
      if (ids.length > 0) {
        try {
          const results = await getMonitoringStatuses({ data: { facilityIds: ids } });
          const statusMap: Record<string, MonitoringStatus> = {};
          for (const entry of results) {
            statusMap[entry.id] = entry.status;
          }
          setStatuses(statusMap);
        } catch {
          // Statuses are non-critical.
        }
      }
    } catch {
      setError("Unable to load your facilities. Please try again.");
    } finally {
      setIsLoading(false);
    }
  }, [isAdmin, showAllFacilities]);

  useEffect(() => {
    if (isSessionPending || !isPreferenceLoaded) return;
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) void fetchFacilities();
    });
    return () => {
      cancelled = true;
    };
  }, [fetchFacilities, isPreferenceLoaded, isSessionPending]);

  const handleCreateFacility = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();

      if (!newFacilityName.trim()) {
        toast.error("Please enter a facility name.");
        return;
      }

      setIsCreating(true);

      try {
        let initialItems: PlacedItem[] | undefined;

        if (newFacilityLayoutImage) {
          initialItems = (await generateFacilityLayoutFromFile(newFacilityLayoutImage)).items;
        }

        const facility = await createFacility({ data: { initialItems, name: newFacilityName.trim() } });
        toast.success(
          initialItems ? "Facility and layout created." : "Facility created. Place its devices on the map.",
        );
        await navigate({ params: { id: facility.id }, search: { mode: "edit" }, to: "/facility/$id" });
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Unable to create the facility. Please try again.");
      } finally {
        setIsCreating(false);
      }
    },
    [navigate, newFacilityLayoutImage, newFacilityName],
  );

  return (
    <div className="flex flex-1 flex-col gap-4 p-4 sm:gap-6 sm:p-6">
      <PlatformPageHeader description="Open one to see its map and live events." title="Facilities">
        <Sheet onOpenChange={setIsSheetOpen} open={isSheetOpen}>
          <SheetTrigger asChild>
            <Button size="sm">
              <PlusIcon data-icon="inline-start" />
              New Facility
            </Button>
          </SheetTrigger>
          <SheetContent side="right">
            <SheetHeader>
              <SheetTitle>Create Facility</SheetTitle>
              <SheetDescription>You place its zones, cameras, and sensors next.</SheetDescription>
            </SheetHeader>

            <form className="flex flex-1 flex-col" onSubmit={handleCreateFacility}>
              <div className="flex flex-1 flex-col gap-5 p-4">
                <Field>
                  <FieldLabel htmlFor="facility-name">Name</FieldLabel>
                  <Input
                    autoFocus
                    disabled={isCreating}
                    id="facility-name"
                    maxLength={MAX_FACILITY_NAME_LENGTH}
                    onChange={(e) => setNewFacilityName(e.target.value)}
                    placeholder="Main Warehouse"
                    value={newFacilityName}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="facility-layout-image">Floor Plan (Optional)</FieldLabel>
                  <Input
                    accept="image/jpeg,image/png,image/webp"
                    disabled={isCreating}
                    id="facility-layout-image"
                    onChange={(event) => setNewFacilityLayoutImage(event.target.files?.[0] ?? null)}
                    type="file"
                  />
                  <FieldDescription>
                    JPEG, PNG, or WebP, up to 8 MB. AI drafts the layout from it, and you can correct it afterwards.
                  </FieldDescription>
                </Field>
              </div>

              <SheetFooter>
                <Button disabled={isCreating || !newFacilityName.trim()} type="submit">
                  {isCreating ? (
                    <>
                      <Loader2Icon className="animate-spin" />
                      {newFacilityLayoutImage ? "Generating Layout…" : "Creating…"}
                    </>
                  ) : newFacilityLayoutImage ? (
                    "Create Facility and Layout"
                  ) : (
                    "Create Facility"
                  )}
                </Button>
              </SheetFooter>
            </form>
          </SheetContent>
        </Sheet>
      </PlatformPageHeader>

      {isLoading ? (
        <FacilityGridSkeleton />
      ) : error ? (
        <PortfolioError message={error} onRetry={() => void fetchFacilities()} />
      ) : facilities.length === 0 ? (
        <Empty className="flex-1 border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Building2Icon />
            </EmptyMedia>
            <EmptyTitle>No Facilities Yet</EmptyTitle>
            <EmptyDescription>Create one, then place its zones, cameras, and sensors on a map.</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button onClick={() => setIsSheetOpen(true)} size="sm">
              <PlusIcon data-icon="inline-start" />
              New Facility
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {facilities.map((facility) => (
            <FacilityCard
              analytics={analytics[facility.id]}
              facility={facility}
              key={facility.id}
              monitoring={statuses[facility.id]}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function FacilityCard({
  analytics,
  facility,
  monitoring,
}: {
  analytics?: FacilityAnalytics;
  facility: FacilityRow;
  monitoring?: MonitoringStatus;
}) {
  const critical = analytics ? countEvents(analytics, "error") : 0;
  return (
    <Link
      className="outline-none focus-visible:ring-2 focus-visible:ring-ring"
      params={{ id: facility.id }}
      to="/facility/$id"
    >
      <Card className="h-full gap-3 pt-0 transition-colors hover:bg-muted/50">
        <FacilityLayoutPreview analytics={analytics} data={facility.data} />
        <CardHeader className="flex items-start justify-between gap-3">
          <CardTitle className="min-w-0 text-base break-words">{facility.name}</CardTitle>
          {analytics ? (
            <StatusBadge style={FACILITY_STATUS[analytics.overallStatus]} />
          ) : (
            <Skeleton className="h-5 w-16" />
          )}
        </CardHeader>
        <CardContent className="mt-auto flex flex-col gap-1.5 text-muted-foreground">
          <p>
            {analytics
              ? analytics.totalDevices === 0
                ? "No devices placed"
                : `${analytics.onlineDevices} of ${formatCount(analytics.monitoredDevices, "device")} reporting`
              : "Checking devices…"}
            {critical ? (
              <span className="font-medium text-destructive">
                {", "}
                {critical} critical in 24 hours
              </span>
            ) : null}
          </p>
          <p className="flex items-center gap-1.5">
            {monitoring ? (
              <>
                <StatusIcon style={MONITORING_STATUS[monitoring]} />
                {MONITORING_STATUS[monitoring].label}
              </>
            ) : (
              "Monitoring status unavailable"
            )}
            {facility.isMember ? null : <span className="ml-auto border px-1.5 py-0.5">Not a Member</span>}
          </p>
        </CardContent>
      </Card>
    </Link>
  );
}

function FacilityGridSkeleton() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {Array.from({ length: 6 }).map((_, i) => (
        <Card key={i} className="p-0 pb-4">
          <Skeleton className="h-40 w-full rounded-none" />
          <CardHeader>
            <Skeleton className="h-4 w-3/4" />
          </CardHeader>
          <CardContent>
            <Skeleton className="h-3 w-1/2" />
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
