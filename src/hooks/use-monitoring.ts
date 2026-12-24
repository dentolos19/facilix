import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { getMonitoringStatus, startMonitoring, stopMonitoring } from "#/lib/functions/monitoring";
import type { MonitoringStatus } from "#/lib/monitoring/types";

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
      if (version === versionRef.current) setStatus(result);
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
        result = await request({ data: { facilityId } });
      } catch {
        // The request may have worked even when its answer was lost.
        result = await getMonitoringStatus({ data: { facilityId } }).catch(() => "error" as const);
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
    isBusy: isChanging,
    refresh,
    status,
  };
}
