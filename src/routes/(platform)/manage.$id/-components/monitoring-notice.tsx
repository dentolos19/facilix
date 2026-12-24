import { Link } from "@tanstack/react-router";
import { CirclePauseIcon, PencilIcon, PlayIcon } from "lucide-react";

import { Button } from "#/components/ui/button";
import { Spinner } from "#/components/ui/spinner";
import type { FacilityAnalytics } from "#/lib/functions/analytics";
import { useMonitoring } from "#/routes/(platform)/facility.$id/-helpers/use-monitoring";

/** Says that the figures are only history while nothing monitors the facility, and starts monitoring. */
export function MonitoringNotice({ analytics, onStarted }: { analytics: FacilityAnalytics; onStarted: () => void }) {
  const { facilityId } = analytics;
  const monitoring = useMonitoring(facilityId);
  // Monitoring needs something to check and a feed from every camera, as on the facility map.
  const unready = analytics.devices.find(({ status, type }) => type === "CCTV" && status === "offline");
  const missing =
    analytics.monitoredDevices === 0
      ? "Add a camera or sensor first."
      : unready
        ? `Choose a video feed for “${unready.name}” first.`
        : null;

  return (
    <section
      aria-label="Monitoring"
      className="flex flex-col gap-3 border bg-muted/50 p-4 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex min-w-0 gap-3">
        <CirclePauseIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0">
          <h2 className="text-sm font-medium">Monitoring is off</h2>
          <p className="text-xs text-muted-foreground">
            The figures below are from earlier. New readings, recordings, and alerts are not collected.
            {missing ? ` ${missing}` : null}
          </p>
        </div>
      </div>
      {missing ? (
        <Button asChild className="max-sm:w-full" variant="outline">
          <Link params={{ id: facilityId }} search={{ mode: "edit" }} to="/facility/$id">
            <PencilIcon data-icon="inline-start" />
            Edit Layout
          </Link>
        </Button>
      ) : (
        <Button
          className="max-sm:w-full"
          disabled={monitoring.isBusy}
          onClick={async () => {
            if (await monitoring.change("start")) onStarted();
          }}
        >
          {monitoring.isBusy ? <Spinner aria-hidden data-icon="inline-start" /> : <PlayIcon data-icon="inline-start" />}
          Start Monitoring
        </Button>
      )}
    </section>
  );
}
