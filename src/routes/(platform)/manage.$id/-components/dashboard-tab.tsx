import { Link } from "@tanstack/react-router";
import {
  GaugeIcon,
  HeartPulseIcon,
  MapIcon,
  MonitorCheckIcon,
  ScanEyeIcon,
  TriangleAlertIcon,
  VideoIcon,
} from "lucide-react";

import { AlertItem } from "#/components/alert-item";
import { EventChart } from "#/components/event-chart";
import { MetricCard } from "#/components/metric-card";
import { StateMessage } from "#/components/state-message";
import { DEVICE_STATUS, DeviceStatusBadge, TONE_ORDER } from "#/components/status-indicator";
import { Button } from "#/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "#/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "#/components/ui/table";
import { formatCount, formatDuration, formatExact, formatMeasurement, formatRelative } from "#/lib/format";
import type { AnalyticsTimeRange, DeviceInfo, FacilityAnalytics } from "#/lib/functions/analytics";
import { isMonitored } from "#/lib/monitoring/health";
import {
  countEvents,
  DashboardControls,
  describeReporting,
  NoAlerts,
  PortfolioError,
  PortfolioLoading,
  RANGE_LABELS,
  RefreshError,
} from "#/routes/(platform)/(dashboard)/-components/portfolio-dashboard-shared";

import { MonitoringNotice } from "./monitoring-notice";

const QUEUE_LENGTH = 6;
const TYPE_NOUNS: Record<string, [string, string]> = {
  CCTV: ["camera", "cameras"],
  Sensor: ["sensor", "sensors"],
  Signal: ["signal", "signals"],
};

interface FacilityDashboardTabProps {
  analytics: FacilityAnalytics | null;
  error: string | null;
  isRefreshing: boolean;
  lastUpdated: Date | null;
  onRangeChange: (range: AnalyticsTimeRange) => void;
  onRefresh: () => void;
  range: AnalyticsTimeRange;
}

/** What needs attention in one facility, and how each of its devices is doing. */
export function FacilityDashboardTab({
  analytics,
  error,
  isRefreshing,
  lastUpdated,
  onRangeChange,
  onRefresh,
  range,
}: FacilityDashboardTabProps) {
  return (
    <div className="flex flex-col gap-4 p-4 sm:gap-6 sm:p-6">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <DashboardControls
          isRefreshing={isRefreshing}
          lastUpdated={lastUpdated}
          onRangeChange={onRangeChange}
          onRefresh={onRefresh}
          range={range}
        />
      </div>
      {analytics ? (
        <>
          {error ? <RefreshError message={error} /> : null}
          {analytics.totalDevices === 0 && analytics.totalEventsInRange === 0 ? (
            <StateMessage
              action={
                <Button asChild size="sm" variant="outline">
                  <Link params={{ id: analytics.facilityId }} search={{ mode: "edit" }} to="/facility/$id">
                    <MapIcon data-icon="inline-start" />
                    Edit the Layout
                  </Link>
                </Button>
              }
              className="min-h-80 border"
              description="Add cameras and sensors to the map, then start monitoring to see figures here."
              icon={MonitorCheckIcon}
              title="No Devices Yet"
            />
          ) : (
            // The range comes from the figures themselves, so labels never run ahead of what is shown.
            <>
              {analytics.overallStatus === "unmonitored" ? (
                <MonitoringNotice analytics={analytics} onStarted={onRefresh} />
              ) : null}
              <Figures analytics={analytics} />
            </>
          )}
        </>
      ) : error ? (
        <PortfolioError message={error} onRetry={onRefresh} />
      ) : (
        <PortfolioLoading />
      )}
    </div>
  );
}

function Figures({ analytics }: { analytics: FacilityAnalytics }) {
  const reporting = describeReporting([analytics]);
  const { devices, facilityId, monitoredDevices, onlineDevices, priorityAlerts, range, recentAlerts } = analytics;
  const rangeLabel = RANGE_LABELS[range].toLowerCase();
  const criticalEvents = countEvents(analytics, "error");
  const aboveThreshold = devices.filter(({ status }) => status === "alert").length;

  return (
    <>
      <section aria-label="Summary" className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 2xl:grid-cols-6">
        <MetricCard
          detail={
            analytics.overallStatus === "unmonitored"
              ? "Not monitored now"
              : analytics.healthScore === null
                ? "No device is reporting"
                : "From device status and events"
          }
          icon={HeartPulseIcon}
          label="Health Score"
          tone={
            analytics.overallStatus === "critical"
              ? "critical"
              : analytics.overallStatus === "attention"
                ? "warning"
                : "neutral"
          }
          value={analytics.healthScore === null ? "–" : `${analytics.healthScore}%`}
        />
        <MetricCard
          detail={reporting.detail}
          icon={MonitorCheckIcon}
          label="Devices Reporting"
          tone={reporting.tone}
          value={`${onlineDevices} / ${monitoredDevices}`}
        />
        <MetricCard
          detail={`${formatCount(countEvents(analytics, "warn"), "warning")}, ${rangeLabel}`}
          icon={TriangleAlertIcon}
          label="Critical Events"
          tone={criticalEvents ? "critical" : "neutral"}
          value={criticalEvents.toLocaleString()}
        />
        <MetricCard
          detail={`Of ${formatCount(devices.filter(({ type }) => type === "Sensor").length, "sensor")}`}
          icon={GaugeIcon}
          label="Above Threshold"
          tone={aboveThreshold ? "warning" : "neutral"}
          value={aboveThreshold.toLocaleString()}
        />
        <MetricCard
          detail={`Seen on camera, ${rangeLabel}`}
          icon={ScanEyeIcon}
          label="CCTV Anomalies"
          tone={analytics.anomalyCount ? "warning" : "neutral"}
          value={analytics.anomalyCount.toLocaleString()}
        />
        <MetricCard
          detail={
            analytics.recordingCount
              ? `${formatDuration(analytics.totalRecordingDurationSec)} of video, ${rangeLabel}`
              : `None in the ${rangeLabel}`
          }
          icon={VideoIcon}
          label="Recordings"
          value={analytics.recordingCount.toLocaleString()}
        />
      </section>

      <section className="grid gap-4 sm:gap-6 xl:grid-cols-2">
        <Card className="pb-0">
          <CardHeader>
            <CardTitle>Needs Attention</CardTitle>
            <CardDescription>Newest critical events and warnings, {rangeLabel}.</CardDescription>
          </CardHeader>
          {priorityAlerts.length === 0 ? (
            <NoAlerts analytics={[analytics]} rangeLabel={rangeLabel} />
          ) : (
            <ul className="divide-y border-t">
              {priorityAlerts.slice(0, QUEUE_LENGTH).map((alert) => (
                <li key={alert.id}>
                  <AlertItem alert={alert} facilityId={facilityId} />
                </li>
              ))}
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
            <EventChart buckets={analytics.eventBuckets} range={range} />
          </CardContent>
        </Card>
      </section>

      <DevicesCard analytics={analytics} />

      <Card className="pb-0">
        <CardHeader>
          <CardTitle>Latest Events</CardTitle>
          <CardDescription>Everything recorded, newest first.</CardDescription>
          <CardAction>
            <Button asChild size="sm" variant="outline">
              <Link params={{ id: facilityId }} search={{ tab: "logs" }} to="/manage/$id">
                View All Logs
              </Link>
            </Button>
          </CardAction>
        </CardHeader>
        {recentAlerts.length === 0 ? (
          <p className="border-t px-4 py-10 text-center text-muted-foreground">
            No events yet. Start monitoring to record them.
          </p>
        ) : (
          <ul className="divide-y border-t">
            {recentAlerts.slice(0, QUEUE_LENGTH).map((alert) => (
              <li key={alert.id}>
                <AlertItem alert={alert} facilityId={facilityId} />
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

/** Every device with its status and last reading, the ones that need attention first. */
function DevicesCard({ analytics }: { analytics: FacilityAnalytics }) {
  const metrics = new Map(analytics.sensorMetrics.map((metric) => [metric.deviceId, metric]));
  const rank = ({ status }: DeviceInfo) => TONE_ORDER[DEVICE_STATUS[status].tone];
  const devices = [...analytics.devices].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
  const summary = analytics.devicesByType
    .map(({ count, type }) => formatCount(count, ...(TYPE_NOUNS[type] ?? [type, type])))
    .join(", ");

  return (
    <Card className="pb-0">
      <CardHeader>
        <CardTitle>Devices</CardTitle>
        <CardDescription>{summary ? `${summary}. Most urgent first.` : "None on the map yet."}</CardDescription>
      </CardHeader>
      {devices.length > 0 ? (
        <Table className="border-t text-sm">
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Device</TableHead>
              <TableHead className="pr-4 text-right sm:pr-2 sm:text-left">Status</TableHead>
              <TableHead className="hidden text-right sm:table-cell">Last Reading</TableHead>
              <TableHead className="hidden text-right lg:table-cell">Battery</TableHead>
              <TableHead className="hidden md:table-cell">Zone</TableHead>
              <TableHead className="hidden pr-4 lg:table-cell">Measured</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {devices.map((device) => {
              const metric = metrics.get(device.id);
              const reading = metric ? formatMeasurement(metric.value, metric.unit) : null;
              return (
                <TableRow className="relative h-12" key={device.id}>
                  <TableCell className="pl-4 whitespace-normal">
                    <Link
                      className="font-medium wrap-anywhere outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
                      params={{ id: device.id }}
                      to="/device/$id"
                    >
                      {device.name || device.type}
                    </Link>
                    <span className="block text-xs text-muted-foreground">
                      {device.type}
                      {reading ? <span className="sm:hidden">, {reading}</span> : null}
                    </span>
                  </TableCell>
                  <TableCell className="pr-4 text-right sm:pr-2 sm:text-left">
                    {isMonitored(device.type) ? (
                      <DeviceStatusBadge status={device.status} />
                    ) : (
                      <span className="text-muted-foreground">Map only</span>
                    )}
                  </TableCell>
                  <TableCell className="hidden text-right font-mono tabular-nums sm:table-cell">
                    {reading ?? "–"}
                  </TableCell>
                  <TableCell className="hidden text-right font-mono tabular-nums lg:table-cell">
                    {metric && metric.batteryPct !== null ? `${Math.round(metric.batteryPct)}%` : "–"}
                  </TableCell>
                  <TableCell className="hidden text-muted-foreground md:table-cell">
                    {device.zoneName ?? "None"}
                  </TableCell>
                  <TableCell className="hidden pr-4 text-muted-foreground lg:table-cell">
                    {metric ? (
                      <time dateTime={metric.timestamp} title={formatExact(metric.timestamp)}>
                        {formatRelative(metric.timestamp)}
                      </time>
                    ) : (
                      "–"
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      ) : null}
    </Card>
  );
}
