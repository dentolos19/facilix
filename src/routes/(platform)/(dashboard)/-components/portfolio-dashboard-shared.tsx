import { Link } from "@tanstack/react-router";
import {
  AlertCircleIcon,
  ArrowRightIcon,
  Building2Icon,
  CircleCheckIcon,
  RefreshCwIcon,
  TriangleAlertIcon,
} from "lucide-react";

import { Button } from "#/components/ui/button";
import { Card, CardContent, CardHeader } from "#/components/ui/card";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "#/components/ui/empty";
import { Skeleton } from "#/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "#/components/ui/toggle-group";
import { formatDateTime } from "#/lib/format";
import type { AnalyticsTimeRange, FacilityAnalytics } from "#/lib/functions/analytics";
import type { LogSeverity } from "#/lib/monitoring/logs";
import { cn } from "#/lib/utils";

import type { PortfolioFacility } from "./use-portfolio-analytics";

export const RANGE_LABELS: Record<AnalyticsTimeRange, string> = {
  "24h": "Last 24 hours",
  "7d": "Last 7 days",
  "30d": "Last 30 days",
};

/** How many events of one severity a facility had in the range. */
export function countEvents(analytics: FacilityAnalytics, severity: LogSeverity): number {
  return analytics.eventCounts.find((item) => item.severity === severity)?.count ?? 0;
}

export function sumBy<Item>(items: Item[], amount: (item: Item) => number): number {
  return items.reduce((total, item) => total + amount(item), 0);
}

/** The newest warnings and critical events of several facilities together. */
export function collectAlerts(facilities: PortfolioFacility[]) {
  return facilities
    .flatMap(({ facility, analytics }) =>
      analytics.priorityAlerts.map((alert) => ({ ...alert, facilityId: facility.id, facilityName: facility.name })),
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function DashboardControls({
  range,
  isRefreshing,
  lastUpdated,
  onRangeChange,
  onRefresh,
}: {
  range: AnalyticsTimeRange;
  isRefreshing: boolean;
  lastUpdated: Date | null;
  onRangeChange: (range: AnalyticsTimeRange) => void;
  onRefresh: () => void;
}) {
  return (
    <>
      {lastUpdated ? (
        <span className="text-xs text-muted-foreground tabular-nums">Updated {formatDateTime(lastUpdated)}</span>
      ) : null}
      <ToggleGroup
        aria-label="Analytics time range"
        onValueChange={(value) => {
          if (value === "24h" || value === "7d" || value === "30d") onRangeChange(value);
        }}
        size="sm"
        spacing={0}
        type="single"
        value={range}
        variant="outline"
      >
        <ToggleGroupItem aria-label="Last 24 hours" value="24h">
          24h
        </ToggleGroupItem>
        <ToggleGroupItem aria-label="Last 7 days" value="7d">
          7d
        </ToggleGroupItem>
        <ToggleGroupItem aria-label="Last 30 days" value="30d">
          30d
        </ToggleGroupItem>
      </ToggleGroup>
      <Button
        aria-label="Refresh facility data"
        disabled={isRefreshing}
        onClick={onRefresh}
        size="icon-sm"
        variant="outline"
      >
        <RefreshCwIcon className={cn(isRefreshing && "animate-spin")} />
      </Button>
    </>
  );
}

/** Says that a list is empty because nothing is wrong. */
export function AllClear({ title, description }: { title: string; description: string }) {
  return (
    <div className="flex min-h-40 flex-1 flex-col items-center justify-center gap-1 px-4 text-center">
      <CircleCheckIcon aria-hidden className="mb-1 size-5 text-ok" />
      <p className="text-sm font-medium">{title}</p>
      <p className="text-muted-foreground">{description}</p>
    </div>
  );
}

export function RefreshError({ message }: { message: string }) {
  return (
    <p className="flex items-center gap-2 border border-warning/30 bg-warning/10 px-3 py-2 text-xs" role="status">
      <TriangleAlertIcon aria-hidden className="size-4 shrink-0 text-warning" />
      These figures may be out of date. {message}
    </p>
  );
}

export function PortfolioLoading() {
  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <Card key={index} size="sm">
            <CardHeader>
              <Skeleton className="h-3 w-24" />
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              <Skeleton className="h-7 w-20" />
              <Skeleton className="h-3 w-32" />
            </CardContent>
          </Card>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Skeleton className="h-72 lg:col-span-2" />
        <Skeleton className="h-72" />
      </div>
      <Skeleton className="h-72" />
    </div>
  );
}

export function PortfolioError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <Empty className="min-h-80 border">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <AlertCircleIcon />
        </EmptyMedia>
        <EmptyTitle>Facility Data Unavailable</EmptyTitle>
        <EmptyDescription>{message}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button onClick={onRetry} size="sm" variant="outline">
          <RefreshCwIcon data-icon="inline-start" />
          Try Again
        </Button>
      </EmptyContent>
    </Empty>
  );
}

export function PortfolioEmpty() {
  return (
    <Empty className="min-h-80 border">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Building2Icon />
        </EmptyMedia>
        <EmptyTitle>No Facilities Yet</EmptyTitle>
        <EmptyDescription>Create a facility and place its cameras and sensors to see them here.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button asChild size="sm" variant="outline">
          <Link to="/dashboard">
            View Facilities
            <ArrowRightIcon data-icon="inline-end" />
          </Link>
        </Button>
      </EmptyContent>
    </Empty>
  );
}
