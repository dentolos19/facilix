import { createFileRoute } from "@tanstack/react-router";
import { RefreshCwIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { ChatAssistant } from "#/components/chat-assistant";
import { DetailShell } from "#/components/detail-shell";
import { FACILITY_STATUS, StatusBadge } from "#/components/status-indicator";
import { Button } from "#/components/ui/button";
import { usePageTitle } from "#/hooks/use-page-title";
import { type AnalyticsTimeRange, type FacilityAnalytics, getFacilityAnalytics } from "#/lib/functions/analytics";
import { pageHead } from "#/lib/seo";

import { FacilityDashboardTab } from "./-components/dashboard-tab";
import { FacilityFeedTab } from "./-components/feed-tab";
import { FacilityLogsTab } from "./-components/logs-tab";

const TABS = [
  { id: "dashboard", label: "Dashboard" },
  { id: "feed", label: "Feed" },
  { id: "logs", label: "Logs" },
  { id: "chat", label: "Chat" },
] as const;
type Tab = (typeof TABS)[number]["id"];

const SUBTITLES: Record<Tab, string> = {
  chat: "Ask about this facility",
  dashboard: "Devices and events",
  feed: "Live cameras and readings",
  logs: "Everything that was recorded",
};

const REFRESH_INTERVAL_MS = 60_000;

export const Route = createFileRoute("/(platform)/manage/$id/")({
  component: Page,
  head: () => pageHead("Manage"),
  validateSearch: (search: Record<string, unknown>): { tab?: string } => ({
    tab: typeof search.tab === "string" ? search.tab : undefined,
  }),
});

function Page() {
  const { id: facilityId } = Route.useParams();
  const { tab } = Route.useSearch();
  const navigate = Route.useNavigate();
  const activeTab = TABS.find(({ id }) => id === tab)?.id ?? "dashboard";

  const [range, setRange] = useState<AnalyticsTimeRange>("24h");
  const { analytics, error, isRefreshing, lastUpdated, refresh } = useFacilityAnalytics(facilityId, range);
  // The feed and the logs load again when this changes.
  const [refreshCount, setRefreshCount] = useState(0);

  usePageTitle(analytics?.facilityName, TABS.find(({ id }) => id === activeTab)?.label);

  return (
    <DetailShell
      actions={
        activeTab === "feed" || activeTab === "logs" ? (
          <Button
            aria-label={activeTab === "feed" ? "Refresh the feed" : "Refresh the logs"}
            onClick={() => setRefreshCount((count) => count + 1)}
            size="icon"
            variant="outline"
          >
            <RefreshCwIcon />
          </Button>
        ) : null
      }
      activeTab={activeTab}
      badge={analytics ? <StatusBadge style={FACILITY_STATUS[analytics.overallStatus]} /> : null}
      contentClassName={activeTab === "chat" ? "flex flex-col overflow-hidden" : undefined}
      facilityId={facilityId}
      onTabChange={(id) => navigate({ replace: true, search: { tab: id === "dashboard" ? undefined : id } })}
      subtitle={SUBTITLES[activeTab]}
      tabs={TABS}
      title={analytics?.facilityName ?? "Manage Facility"}
    >
      {activeTab === "dashboard" ? (
        <FacilityDashboardTab
          analytics={analytics}
          error={error}
          isRefreshing={isRefreshing}
          lastUpdated={lastUpdated}
          onRangeChange={setRange}
          onRefresh={refresh}
          range={range}
        />
      ) : null}
      {activeTab === "feed" ? <FacilityFeedTab facilityId={facilityId} refreshCount={refreshCount} /> : null}
      {activeTab === "logs" ? (
        <div className="p-4 sm:p-6">
          <FacilityLogsTab facilityId={facilityId} key={refreshCount} />
        </div>
      ) : null}
      {activeTab === "chat" ? <ChatAssistant facilityId={facilityId} hideHeader /> : null}
    </DetailShell>
  );
}

/** A facility's figures for a range. The previous ones stay on screen while new ones load. */
function useFacilityAnalytics(facilityId: string, range: AnalyticsTimeRange) {
  const [analytics, setAnalytics] = useState<FacilityAnalytics | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const requestId = useRef(0);

  const refresh = useCallback(async () => {
    const request = ++requestId.current;
    setIsRefreshing(true);
    try {
      const result = await getFacilityAnalytics({ data: { facilityId, range } });
      if (request !== requestId.current) return;
      setAnalytics(result);
      setError(null);
      setLastUpdated(new Date());
    } catch (error) {
      if (request !== requestId.current) return;
      setError(error instanceof Error ? error.message : "Unable to load the figures.");
    } finally {
      if (request === requestId.current) setIsRefreshing(false);
    }
  }, [facilityId, range]);

  useEffect(() => {
    const requests = requestId;
    void Promise.resolve().then(refresh);
    // An operator leaves this page open, so the figures keep up while someone can see them.
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, REFRESH_INTERVAL_MS);
    return () => {
      requests.current++;
      clearInterval(timer);
    };
  }, [refresh]);

  return { analytics, error, isRefreshing, lastUpdated, refresh };
}
