"use client";

import { createFileRoute } from "@tanstack/react-router";
import { CircleCheckIcon, Loader2Icon, OctagonXIcon, RefreshCwIcon, WorkflowIcon } from "lucide-react";
import { startTransition, useCallback, useEffect, useRef, useState } from "react";

import { MetricCard } from "#/components/metric-card";
import { ProcessList } from "#/components/process-list";
import { PROCESS_STATUS } from "#/components/status-indicator";
import { Button } from "#/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "#/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "#/components/ui/empty";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "#/components/ui/select";
import { Skeleton } from "#/components/ui/skeleton";
import { getFacilities } from "#/lib/functions/facility";
import {
  type FacilityProcessRow,
  type FacilityProcessStatus,
  getAccessibleFacilityProcesses,
  PROCESS_STATUSES,
} from "#/lib/functions/facility-processes";
import { isProcessActive } from "#/lib/monitoring/process-steps";
import { cn } from "#/lib/utils";

import { PlatformPageHeader } from "./-components/platform-page-header";
import { PortfolioError, RefreshError } from "./-components/portfolio-dashboard-shared";

export const Route = createFileRoute("/(platform)/(dashboard)/workflows")({
  component: Page,
  head: () => ({ meta: [{ title: "Workflows | Facilix" }] }),
});

const REFRESH_INTERVAL_MS = 5000;

function Page() {
  const [processes, setProcesses] = useState<FacilityProcessRow[]>([]);
  const [status, setStatus] = useState<FacilityProcessStatus | "all">("all");
  const [facilityId, setFacilityId] = useState("all");
  const [facilities, setFacilities] = useState<Array<{ id: string; name: string }>>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  const count = (isMatch: (status: FacilityProcessStatus) => boolean) =>
    processes.filter((process) => isMatch(process.status)).length;
  const activeCount = count(isProcessActive);
  const failedCount = count((value) => value === "errored");
  const hasActiveProcesses = activeCount > 0;
  const isFiltered = facilityId !== "all" || status !== "all";

  const loadProcesses = useCallback(
    async (refresh = false) => {
      const currentRequest = ++requestId.current;
      if (refresh) setIsRefreshing(true);
      else setIsLoading(true);
      setError(null);
      try {
        const data = await getAccessibleFacilityProcesses({
          data: {
            facilityId: facilityId === "all" ? undefined : facilityId,
            status: status === "all" ? undefined : status,
          },
        });
        // A slow answer for an earlier filter never replaces the current one.
        if (currentRequest === requestId.current) startTransition(() => setProcesses(data as FacilityProcessRow[]));
      } catch {
        if (currentRequest === requestId.current) setError("Unable to load the workflows. Please try again.");
      } finally {
        if (currentRequest === requestId.current) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [facilityId, status],
  );

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) void loadProcesses();
    });
    return () => {
      cancelled = true;
    };
  }, [loadProcesses]);

  useEffect(() => {
    getFacilities()
      .then((rows) => setFacilities(rows.map((facility) => ({ id: facility.id, name: facility.name }))))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!hasActiveProcesses) return;
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") void loadProcesses(true);
    }, REFRESH_INTERVAL_MS);
    return () => window.clearInterval(interval);
  }, [hasActiveProcesses, loadProcesses]);

  return (
    <div className="flex flex-1 flex-col gap-4 p-4 sm:gap-6 sm:p-6">
      <PlatformPageHeader description="How each CCTV recording was analyzed." title="Workflows">
        <Button disabled={isRefreshing} onClick={() => void loadProcesses(true)} size="sm" variant="outline">
          <RefreshCwIcon className={cn(isRefreshing && "animate-spin")} data-icon="inline-start" />
          Refresh
        </Button>
      </PlatformPageHeader>

      {error && processes.length === 0 ? (
        <PortfolioError message={error} onRetry={() => void loadProcesses()} />
      ) : (
        <>
          {error ? <RefreshError message={error} /> : null}

          <section aria-label="Summary" className="grid grid-cols-[repeat(auto-fit,minmax(6.5rem,1fr))] gap-3 sm:gap-4">
            <MetricCard
              detail="Queued or running"
              icon={Loader2Icon}
              label="Active"
              tone={activeCount ? "info" : "neutral"}
              value={activeCount.toLocaleString()}
            />
            <MetricCard
              detail="Did not finish"
              icon={OctagonXIcon}
              label="Failed"
              tone={failedCount ? "critical" : "neutral"}
              value={failedCount.toLocaleString()}
            />
            <MetricCard
              detail="Analyzed"
              icon={CircleCheckIcon}
              label="Complete"
              value={count((value) => value === "complete").toLocaleString()}
            />
          </section>

          <Card className="pb-0">
            <CardHeader className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle>Recordings</CardTitle>
                <CardDescription>
                  {hasActiveProcesses ? "Newest first. Updates every five seconds." : "Newest first."}
                </CardDescription>
              </div>
              <div className="flex flex-wrap gap-2">
                <Select onValueChange={setFacilityId} value={facilityId}>
                  <SelectTrigger aria-label="Facility" className="max-w-52">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectItem value="all">All Facilities</SelectItem>
                      {facilities.map(({ id, name }) => (
                        <SelectItem key={id} value={id}>
                          {name}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
                <Select onValueChange={(value) => setStatus(value as FacilityProcessStatus | "all")} value={status}>
                  <SelectTrigger aria-label="Status">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectItem value="all">All Statuses</SelectItem>
                      {PROCESS_STATUSES.map((item) => (
                        <SelectItem key={item} value={item}>
                          {PROCESS_STATUS[item].label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </div>
            </CardHeader>
            {isLoading ? (
              <CardContent className="flex flex-col gap-3 pb-4">
                {Array.from({ length: 4 }, (_, index) => (
                  <Skeleton className="h-12 w-full" key={index} />
                ))}
              </CardContent>
            ) : processes.length === 0 ? (
              <Empty className="min-h-56 border-t">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <WorkflowIcon />
                  </EmptyMedia>
                  <EmptyTitle>{isFiltered ? "No Matching Recordings" : "No Recordings Yet"}</EmptyTitle>
                  <EmptyDescription>
                    {isFiltered
                      ? "Choose another facility or status."
                      : "Start monitoring a facility that has a camera. Its recordings appear here."}
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <ProcessList processes={processes} showFacility />
            )}
          </Card>
        </>
      )}
    </div>
  );
}
