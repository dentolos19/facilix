import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { getMonitoringStatus, startMonitoring, stopMonitoring } from "#/lib/functions/server";
import type { MonitoringStatus } from "#/lib/monitoring/types";

const POLL_INTERVAL_MS = 500;
const RETRY_INTERVAL_MS = 1_000;

/** Whether the facility is monitored, and the switch for it. */
export function useMonitoring(facilityId: string) {
  const [status, setStatus] = useState<MonitoringStatus>("stopped");
  const [isChanging, setIsChanging] = useState(false);
  /** Answers to earlier requests are dropped. */
  const versionRef = useRef(0);
  const isChangingRef = useRef(false);

  const refresh = useCallback(async () => {
    if (isChangingRef.current) return;
    const version = ++versionRef.current;
    try {
      const result = await getMonitoringStatus({ data: { facilityId } });
      if (version === versionRef.current) setStatus(result.status);
    } catch {
      // The last known status stays until the next refresh.
    }
  }, [facilityId]);

  useEffect(() => {
    const version = versionRef;
    void refresh();
    return () => {
      version.current++;
    };
  }, [refresh]);

  // Follows a start or stop made elsewhere until it is done.
  useEffect(() => {
    if (isChanging || (status !== "starting" && status !== "stopping")) return;
    let isCanceled = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      const version = versionRef.current;
      let delay = POLL_INTERVAL_MS;
      try {
        const result = await getMonitoringStatus({ data: { facilityId } });
        if (isCanceled || version !== versionRef.current) return;
        setStatus(result.status);
        if (result.status !== "starting" && result.status !== "stopping") return;
      } catch {
        delay = RETRY_INTERVAL_MS;
      }
      if (!isCanceled) timer = setTimeout(poll, delay);
    };
    timer = setTimeout(poll, POLL_INTERVAL_MS);
    return () => {
      isCanceled = true;
      clearTimeout(timer);
    };
  }, [facilityId, isChanging, status]);

  /** Starts or stops monitoring, and says whether it worked. */
  const change = useCallback(
    async (action: "start" | "stop"): Promise<boolean> => {
      if (isChangingRef.current) return false;
      const version = ++versionRef.current;
      const target: MonitoringStatus = action === "start" ? "running" : "stopped";
      isChangingRef.current = true;
      setIsChanging(true);
      setStatus(action === "start" ? "starting" : "stopping");

      let result: MonitoringStatus;
      try {
        const request = action === "start" ? startMonitoring : stopMonitoring;
        result = (await request({ data: { facilityId } })).status;
      } catch {
        // The request may have worked even when its answer was lost.
        result = await getMonitoringStatus({ data: { facilityId } }).then(
          (current) => current.status,
          () => "error" as const,
        );
      }
      isChangingRef.current = false;
      if (version !== versionRef.current) return false;

      setStatus(result);
      setIsChanging(false);
      if (result === target) toast.success(action === "start" ? "Monitoring started." : "Monitoring stopped.");
      else toast.error(`Unable to ${action} monitoring. Please try again.`);
      return result === target;
    },
    [facilityId],
  );

  return {
    change,
    isBusy: isChanging || status === "starting" || status === "stopping",
    refresh,
    status,
  };
}
