"use client";

import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Building2Icon,
  CctvIcon,
  ChevronRightIcon,
  EyeIcon,
  OctagonAlertIcon,
  ShieldCheckIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { useState } from "react";

import { AlertItem } from "#/components/alert-item";
import { MetricCard } from "#/components/metric-card";
import { DeviceStatusBadge, FACILITY_STATUS, SEVERITY, StatusBadge, TONE_COLOR } from "#/components/status-indicator";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "#/components/ui/card";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "#/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "#/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "#/components/ui/toggle-group";
import { formatCount } from "#/lib/format";
import type { AnalyticsTimeRange, FacilityAnalytics } from "#/lib/functions/analytics";

import { PlatformPageHeader } from "./-components/platform-page-header";
import {
  AllClear,
  collectAlerts,
  countEvents,
  DashboardControls,
  NoAlerts,
  PortfolioEmpty,
  PortfolioError,
  PortfolioLoading,
  RANGE_LABELS,
  RefreshError,
  sumBy,
} from "./-components/portfolio-dashboard-shared";
import { usePortfolioAnalytics } from "./-components/use-portfolio-analytics";

export const Route = createFileRoute("/(platform)/(dashboard)/security")({
  component: RouteComponent,
  head: () => ({ meta: [{ title: "Security | Facilix" }] }),
});

type SeverityFilter = "all" | "error" | "warn";

const MAX_ALERTS = 25;

function camerasOf(analytics: FacilityAnalytics) {
  return analytics.devices.filter((device) => device.type === "CCTV");
}

function RouteComponent() {
  const [range, setRange] = useState<AnalyticsTimeRange>("24h");
  const [facilityFilter, setFacilityFilter] = useState("all");
  const [severityFilter, setSeverityFilter] = useState<SeverityFilter>("all");
  const { facilities, isLoading, isRefreshing, error, lastUpdated, refresh } = usePortfolioAnalytics(range);

  const isFiltered = facilities.some((item) => item.facility.id === facilityFilter);
  const scoped = isFiltered ? facilities.filter((item) => item.facility.id === facilityFilter) : facilities;
  const rangeLabel = RANGE_LABELS[range].toLowerCase();

  const criticalCount = sumBy(scoped, ({ analytics }) => countEvents(analytics, "error"));
  const warningCount = sumBy(scoped, ({ analytics }) => countEvents(analytics, "warn"));
  const anomalyCount = sumBy(scoped, ({ analytics }) => analytics.anomalyCount);
  const cameras = scoped.flatMap(({ facility, analytics }) =>
    camerasOf(analytics).map((camera) => ({ ...camera, facilityName: facility.name })),
  );
  /** Cameras that should show something and do not. The unmonitored ones are counted by facility instead. */
  const camerasOut = cameras.filter((camera) => camera.status !== "online" && camera.status !== "unmonitored");
  const watching = cameras.filter((camera) => camera.status === "online").length;
  const unwatched = scoped
    .map(({ analytics, facility }) => ({
      count: camerasOf(analytics).filter((camera) => camera.status === "unmonitored").length,
      id: facility.id,
      name: facility.name,
    }))
    .filter(({ count }) => count > 0);
  const unwatchedCount = sumBy(unwatched, ({ count }) => count);
  const unaffected = scoped.filter(
    ({ analytics }) =>
      countEvents(analytics, "error") + countEvents(analytics, "warn") === 0 &&
      camerasOf(analytics).every((camera) => camera.status === "online" || camera.status === "unmonitored"),
  );
  const affected = scoped.length - unaffected.length;
  // A facility that nothing watches or reports from is not known to be clear.
  const unknown = unaffected.filter(
    ({ analytics }) => analytics.overallStatus === "unknown" || analytics.overallStatus === "unmonitored",
  ).length;
  const clear = unaffected.length - unknown;

  const alerts = collectAlerts(scoped).filter((alert) => severityFilter === "all" || alert.severity === severityFilter);
  const volume = scoped
    .map(({ facility, analytics }) => ({
      critical: countEvents(analytics, "error"),
      id: facility.id,
      name: facility.name,
      warning: countEvents(analytics, "warn"),
    }))
    .filter((item) => item.critical + item.warning > 0)
    .sort((a, b) => b.critical - a.critical || b.warning - a.warning);

  return (
    <div className="flex flex-1 flex-col gap-4 p-4 sm:gap-6 sm:p-6">
      <PlatformPageHeader description="Alerts and camera coverage across your facilities." title="Security">
        <DashboardControls
          isRefreshing={isRefreshing}
          lastUpdated={lastUpdated}
          onRangeChange={setRange}
          onRefresh={refresh}
          range={range}
        />
        <Select onValueChange={setFacilityFilter} value={facilityFilter}>
          <SelectTrigger aria-label="Facility" className="max-w-52" size="sm">
            <Building2Icon />
            <SelectValue placeholder="All Facilities" />
          </SelectTrigger>
          <SelectContent align="end">
            <SelectGroup>
              <SelectItem value="all">All Facilities</SelectItem>
              {facilities.map(({ facility }) => (
                <SelectItem key={facility.id} value={facility.id}>
                  {facility.name}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </PlatformPageHeader>

      {isLoading && facilities.length === 0 ? (
        <PortfolioLoading />
      ) : error && facilities.length === 0 ? (
        <PortfolioError message={error} onRetry={refresh} />
      ) : facilities.length === 0 ? (
        <PortfolioEmpty />
      ) : (
        <>
          {error ? <RefreshError message={error} /> : null}

          <section
            aria-label="Summary"
            className="grid grid-cols-2 gap-3 *:last:col-span-2 sm:gap-4 lg:grid-cols-5 lg:*:last:col-span-1"
          >
            <MetricCard
              detail={RANGE_LABELS[range]}
              icon={OctagonAlertIcon}
              label="Critical Events"
              tone={criticalCount ? "critical" : "neutral"}
              value={criticalCount.toLocaleString()}
            />
            <MetricCard
              detail={RANGE_LABELS[range]}
              icon={TriangleAlertIcon}
              label="Warnings"
              tone={warningCount ? "warning" : "neutral"}
              value={warningCount.toLocaleString()}
            />
            <MetricCard
              detail={
                [
                  camerasOut.length ? `${camerasOut.length} without video` : null,
                  unwatchedCount ? `${unwatchedCount} not monitored` : null,
                ]
                  .filter(Boolean)
                  .join(", ") || (cameras.length ? "All monitored" : "No cameras")
              }
              icon={CctvIcon}
              label="Cameras Watching"
              tone={camerasOut.length ? "critical" : "neutral"}
              value={`${watching} / ${cameras.length}`}
            />
            <MetricCard
              detail="Seen on camera"
              icon={EyeIcon}
              label="Anomalies"
              value={anomalyCount.toLocaleString()}
            />
            <div className="col-span-2 *:h-full lg:col-span-1">
              <MetricCard
                detail={unknown ? `${clear} clear, ${unknown} not known` : `${clear} clear`}
                icon={ShieldCheckIcon}
                label="Facilities Affected"
                value={`${affected} / ${scoped.length}`}
              />
            </div>
          </section>

          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 sm:gap-6 xl:grid-cols-3">
            <Card className="pb-0 xl:col-span-2">
              <CardHeader className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle>Alerts</CardTitle>
                  <CardDescription>Newest first. Open one to see its evidence.</CardDescription>
                </div>
                <ToggleGroup
                  aria-label="Severity"
                  onValueChange={(value) => {
                    if (value === "all" || value === "error" || value === "warn") setSeverityFilter(value);
                  }}
                  size="sm"
                  spacing={0}
                  type="single"
                  value={severityFilter}
                  variant="outline"
                >
                  <ToggleGroupItem value="all">All</ToggleGroupItem>
                  <ToggleGroupItem value="error">{SEVERITY.error.label}</ToggleGroupItem>
                  <ToggleGroupItem value="warn">{SEVERITY.warn.label}</ToggleGroupItem>
                </ToggleGroup>
              </CardHeader>
              {alerts.length === 0 ? (
                severityFilter === "all" ? (
                  <NoAlerts analytics={scoped.map(({ analytics }) => analytics)} rangeLabel={rangeLabel} />
                ) : (
                  <AllClear description="Choose All to see every alert." isCertain={false} title="No alerts to show" />
                )
              ) : (
                <ul className="divide-y border-t">
                  {alerts.slice(0, MAX_ALERTS).map((alert) => (
                    <li key={alert.id}>
                      <AlertItem
                        alert={alert}
                        facilityId={alert.facilityId}
                        facilityName={isFiltered ? undefined : alert.facilityName}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <div className="grid gap-4 sm:gap-6">
              <Card className="pb-0">
                <CardHeader>
                  <CardTitle>Cameras Not Watching</CardTitle>
                  <CardDescription>Areas where nothing would be noticed now.</CardDescription>
                </CardHeader>
                {camerasOut.length + unwatched.length === 0 ? (
                  <AllClear
                    description={cameras.length ? "Every camera is monitored." : "No cameras are set up."}
                    title={cameras.length ? "Full coverage" : "No cameras"}
                  />
                ) : (
                  <ul className="divide-y border-t">
                    {camerasOut.map((camera) => (
                      <li key={camera.id}>
                        <Link
                          className="flex min-h-12 items-center gap-3 px-4 py-2.5 outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                          params={{ id: camera.id }}
                          to="/device/$id"
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium">{camera.name}</span>
                            <span className="block truncate text-muted-foreground">
                              {camera.facilityName}, {camera.zoneName ?? "no zone"}
                            </span>
                          </span>
                          <DeviceStatusBadge status={camera.status} />
                          <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                        </Link>
                      </li>
                    ))}
                    {unwatched.map(({ count, id, name }) => (
                      <li key={id}>
                        <Link
                          className="flex min-h-12 items-center gap-3 px-4 py-2.5 outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                          params={{ id }}
                          to="/facility/$id"
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium">{name}</span>
                            <span className="block truncate text-muted-foreground">{formatCount(count, "camera")}</span>
                          </span>
                          <DeviceStatusBadge status="unmonitored" />
                          <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Alerts by Facility</CardTitle>
                  <CardDescription>{RANGE_LABELS[range]}.</CardDescription>
                </CardHeader>
                <CardContent>
                  {volume.length === 0 ? (
                    <p className="text-muted-foreground">No critical events or warnings.</p>
                  ) : (
                    <VolumeBars items={volume} />
                  )}
                </CardContent>
              </Card>
            </div>
          </div>

          <Card className="pb-0">
            <CardHeader>
              <CardTitle>Facilities</CardTitle>
              <CardDescription>Alerts and cameras for each facility.</CardDescription>
            </CardHeader>
            <Table className="border-t text-sm">
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">Facility</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="hidden text-right sm:table-cell">Critical</TableHead>
                  <TableHead className="hidden text-right sm:table-cell">Warnings</TableHead>
                  <TableHead className="hidden text-right md:table-cell">Anomalies</TableHead>
                  <TableHead className="hidden pr-4 text-right md:table-cell">Cameras Watching</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {scoped.map(({ facility, analytics }) => {
                  const facilityCameras = camerasOf(analytics);
                  const online = facilityCameras.filter((camera) => camera.status === "online").length;
                  return (
                    <TableRow className="relative h-12" key={facility.id}>
                      <TableCell className="pl-4 whitespace-normal">
                        <Link
                          className="font-medium outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
                          params={{ id: facility.id }}
                          search={{ tab: "logs" }}
                          to="/manage/$id"
                        >
                          {facility.name}
                        </Link>
                        <span className="block text-xs text-muted-foreground sm:hidden">
                          {countEvents(analytics, "error")} critical, {online} / {facilityCameras.length} cameras
                        </span>
                      </TableCell>
                      <TableCell>
                        <StatusBadge style={FACILITY_STATUS[analytics.overallStatus]} />
                      </TableCell>
                      <TableCell className="hidden text-right font-mono tabular-nums sm:table-cell">
                        {countEvents(analytics, "error")}
                      </TableCell>
                      <TableCell className="hidden text-right font-mono tabular-nums sm:table-cell">
                        {countEvents(analytics, "warn")}
                      </TableCell>
                      <TableCell className="hidden text-right font-mono tabular-nums md:table-cell">
                        {analytics.anomalyCount}
                      </TableCell>
                      <TableCell className="hidden pr-4 text-right font-mono tabular-nums md:table-cell">
                        {online} / {facilityCameras.length}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Card>
        </>
      )}
    </div>
  );
}

interface FacilityVolume {
  critical: number;
  id: string;
  name: string;
  warning: number;
}

/** One bar per facility, with its counts written out so the length never has to be measured. */
function VolumeBars({ items }: { items: FacilityVolume[] }) {
  const longest = Math.max(...items.map((item) => item.critical + item.warning));
  return (
    <ul className="flex flex-col gap-3">
      {items.map((item) => (
        <li key={item.id}>
          <div className="flex items-baseline justify-between gap-3">
            <span className="truncate font-medium">{item.name}</span>
            <span className="shrink-0 text-muted-foreground tabular-nums">
              {item.critical} critical, {formatCount(item.warning, "warning")}
            </span>
          </div>
          <div aria-hidden className="mt-1.5 flex h-2 gap-px bg-muted">
            <div style={{ background: TONE_COLOR.critical, width: `${(item.critical / longest) * 100}%` }} />
            <div style={{ background: TONE_COLOR.warning, width: `${(item.warning / longest) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
