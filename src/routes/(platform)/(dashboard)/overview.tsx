"use client";

import { createFileRoute, Link } from "@tanstack/react-router";
import { Building2Icon, HeartPulseIcon, MonitorCheckIcon, TriangleAlertIcon } from "lucide-react";
import { useState } from "react";

import { AlertItem } from "#/components/alert-item";
import { EventChart } from "#/components/event-chart";
import { MetricCard } from "#/components/metric-card";
import { FACILITY_STATUS, StatusBadge } from "#/components/status-indicator";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "#/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "#/components/ui/table";
import { formatCount, formatRelative } from "#/lib/format";
import type { AnalyticsTimeRange } from "#/lib/functions/analytics";

import { PlatformPageHeader } from "./-components/platform-page-header";
import {
  collectAlerts,
  countEvents,
  DashboardControls,
  describeReporting,
  NoAlerts,
  PortfolioEmpty,
  PortfolioError,
  PortfolioLoading,
  RANGE_LABELS,
  RefreshError,
  sumBy,
} from "./-components/portfolio-dashboard-shared";
import { usePortfolioAnalytics } from "./-components/use-portfolio-analytics";

export const Route = createFileRoute("/(platform)/(dashboard)/overview")({
  component: RouteComponent,
  head: () => ({ meta: [{ title: "Overview | Facilix" }] }),
});

const STATUS_PRIORITY = { critical: 0, attention: 1, unmonitored: 2, unknown: 3, normal: 4 } as const;
const QUEUE_LENGTH = 6;

function RouteComponent() {
  const [range, setRange] = useState<AnalyticsTimeRange>("24h");
  const { facilities, isLoading, isRefreshing, error, lastUpdated, refresh } = usePortfolioAnalytics(range);

  const rangeLabel = RANGE_LABELS[range].toLowerCase();
  const monitoredDevices = sumBy(facilities, ({ analytics }) => analytics.monitoredDevices);
  const onlineDevices = sumBy(facilities, ({ analytics }) => analytics.onlineDevices);
  const totalZones = sumBy(facilities, ({ analytics }) => analytics.zoneCount);
  const criticalEvents = sumBy(facilities, ({ analytics }) => countEvents(analytics, "error"));
  const warnings = sumBy(facilities, ({ analytics }) => countEvents(analytics, "warn"));
  const needAttention = facilities.filter(
    ({ analytics }) => analytics.overallStatus === "critical" || analytics.overallStatus === "attention",
  ).length;
  const unmonitored = facilities.filter(({ analytics }) => analytics.overallStatus === "unmonitored").length;
  const reporting = describeReporting(facilities.map(({ analytics }) => analytics));
  const scores = facilities.flatMap(({ analytics }) => analytics.healthScore ?? []);
  const averageHealth = scores.length ? Math.round(sumBy(scores, (score) => score) / scores.length) : null;

  const alerts = collectAlerts(facilities);
  const rankedFacilities = [...facilities].sort(
    (a, b) =>
      STATUS_PRIORITY[a.analytics.overallStatus] - STATUS_PRIORITY[b.analytics.overallStatus] ||
      (a.analytics.healthScore ?? 100) - (b.analytics.healthScore ?? 100) ||
      countEvents(b.analytics, "error") - countEvents(a.analytics, "error"),
  );

  return (
    <div className="flex flex-1 flex-col gap-4 p-4 sm:gap-6 sm:p-6">
      <PlatformPageHeader description="What needs attention across your facilities." title="Overview">
        <DashboardControls
          isRefreshing={isRefreshing}
          lastUpdated={lastUpdated}
          onRangeChange={setRange}
          onRefresh={refresh}
          range={range}
        />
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

          <section aria-label="Summary" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            <MetricCard
              detail={
                [
                  needAttention ? `${needAttention} ${needAttention === 1 ? "needs" : "need"} attention` : null,
                  unmonitored ? `${unmonitored} not monitored` : null,
                ]
                  .filter(Boolean)
                  .join(", ") || `${formatCount(totalZones, "zone")} in total`
              }
              icon={Building2Icon}
              label="Facilities"
              tone={needAttention ? "warning" : "neutral"}
              value={facilities.length.toLocaleString()}
            />
            <MetricCard
              detail={reporting.detail}
              icon={MonitorCheckIcon}
              label="Devices Reporting"
              tone={reporting.tone}
              value={`${onlineDevices} / ${monitoredDevices}`}
            />
            <MetricCard
              detail={`${formatCount(warnings, "warning")}, ${rangeLabel}`}
              icon={TriangleAlertIcon}
              label="Critical Events"
              tone={criticalEvents ? "critical" : "neutral"}
              value={criticalEvents.toLocaleString()}
            />
            <MetricCard
              detail={averageHealth === null ? "No facility is reporting" : "Average of reporting facilities"}
              icon={HeartPulseIcon}
              label="Health Score"
              value={averageHealth === null ? "–" : `${averageHealth}%`}
            />
          </section>

          <section className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:gap-6 xl:grid-cols-2">
            <Card className="pb-0">
              <CardHeader>
                <CardTitle>Needs Attention</CardTitle>
                <CardDescription>Newest critical events and warnings, {rangeLabel}.</CardDescription>
              </CardHeader>
              {alerts.length === 0 ? (
                <NoAlerts analytics={facilities.map(({ analytics }) => analytics)} rangeLabel={rangeLabel} />
              ) : (
                <ul className="divide-y border-t">
                  {alerts.slice(0, QUEUE_LENGTH).map((alert) => (
                    <li key={alert.id}>
                      <AlertItem alert={alert} facilityId={alert.facilityId} facilityName={alert.facilityName} />
                    </li>
                  ))}
                  {alerts.length > QUEUE_LENGTH ? (
                    <li>
                      <Link
                        className="flex min-h-11 items-center justify-center font-medium outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                        to="/security"
                      >
                        View All Alerts
                      </Link>
                    </li>
                  ) : null}
                </ul>
              )}
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Events by Severity</CardTitle>
                <CardDescription>
                  {range === "24h" ? "Per hour" : "Per day"}, {rangeLabel}.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <EventChart buckets={facilities.flatMap(({ analytics }) => analytics.eventBuckets)} range={range} />
              </CardContent>
            </Card>
          </section>

          <Card className="pb-0">
            <CardHeader>
              <CardTitle>Facilities</CardTitle>
              <CardDescription>Most urgent first.</CardDescription>
            </CardHeader>
            <Table className="border-t text-sm">
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">Facility</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="hidden text-right md:table-cell">Health</TableHead>
                  <TableHead className="hidden text-right sm:table-cell">Reporting</TableHead>
                  <TableHead className="hidden text-right sm:table-cell">Critical</TableHead>
                  <TableHead className="hidden text-right md:table-cell">Warnings</TableHead>
                  <TableHead className="hidden pr-4 lg:table-cell">Latest Event</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rankedFacilities.map(({ facility, analytics }) => {
                  const latestEvent = analytics.recentAlerts[0];
                  const reporting = `${analytics.onlineDevices} / ${analytics.monitoredDevices}`;
                  return (
                    <TableRow className="relative h-12" key={facility.id}>
                      <TableCell className="pl-4 whitespace-normal">
                        <Link
                          className="font-medium outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
                          params={{ id: facility.id }}
                          to="/manage/$id"
                        >
                          {facility.name}
                        </Link>
                        <span className="block text-xs text-muted-foreground sm:hidden">
                          {reporting} reporting, {countEvents(analytics, "error")} critical
                        </span>
                      </TableCell>
                      <TableCell>
                        <StatusBadge style={FACILITY_STATUS[analytics.overallStatus]} />
                      </TableCell>
                      <TableCell className="hidden text-right font-mono tabular-nums md:table-cell">
                        {analytics.healthScore === null ? "–" : `${analytics.healthScore}%`}
                      </TableCell>
                      <TableCell className="hidden text-right font-mono tabular-nums sm:table-cell">
                        {reporting}
                      </TableCell>
                      <TableCell className="hidden text-right font-mono tabular-nums sm:table-cell">
                        {countEvents(analytics, "error")}
                      </TableCell>
                      <TableCell className="hidden text-right font-mono tabular-nums md:table-cell">
                        {countEvents(analytics, "warn")}
                      </TableCell>
                      <TableCell className="hidden pr-4 text-muted-foreground lg:table-cell">
                        {latestEvent ? formatRelative(latestEvent.createdAt) : "None"}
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
