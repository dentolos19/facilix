import { useCallback, useEffect, useRef, useState } from "react";

import { useSession } from "#/lib/auth/client";
import { type AnalyticsTimeRange, type FacilityAnalytics, getFacilityAnalytics } from "#/lib/functions/analytics";
import { type FacilityRow, getFacilities } from "#/lib/functions/facility";
import { showsAllFacilities } from "#/lib/preferences";

const REFRESH_INTERVAL_MS = 60_000;

export interface PortfolioFacility {
  facility: FacilityRow;
  analytics: FacilityAnalytics;
}

export function usePortfolioAnalytics(range: AnalyticsTimeRange) {
  const { data: session } = useSession();
  const [facilities, setFacilities] = useState<PortfolioFacility[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const requestId = useRef(0);

  const includeAll = showsAllFacilities(session?.user);

  const load = useCallback(
    async (silent = false) => {
      const currentRequest = ++requestId.current;
      if (silent) setIsRefreshing(true);
      else setIsLoading(true);
      setError(null);

      try {
        const facilityRows = await getFacilities({ data: { includeAll } });
        const analytics = await Promise.all(
          facilityRows.map((facility) => getFacilityAnalytics({ data: { facilityId: facility.id, range } })),
        );

        if (currentRequest !== requestId.current) return;

        setFacilities(facilityRows.map((facility, index) => ({ facility, analytics: analytics[index] })));
        setLastUpdated(new Date());
      } catch (cause) {
        if (currentRequest !== requestId.current) return;
        setError(cause instanceof Error ? cause.message : "Failed to load facility analytics.");
      } finally {
        if (currentRequest === requestId.current) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [includeAll, range],
  );

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) void load();
    });
    return () => {
      cancelled = true;
    };
  }, [load]);

  // An operator leaves these pages open, so the figures keep up while someone can see them.
  useEffect(() => {
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") void load(true);
    }, REFRESH_INTERVAL_MS);
    return () => window.clearInterval(interval);
  }, [load]);

  const refresh = useCallback(() => {
    void load(facilities.length > 0);
  }, [facilities.length, load]);

  return { facilities, isLoading, isRefreshing, error, lastUpdated, refresh };
}
