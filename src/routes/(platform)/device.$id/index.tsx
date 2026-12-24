import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { LoadFailed } from "#/components/load-failed";
import Loading from "#/components/loading";
import { usePageTitle } from "#/hooks/use-page-title";
import { type DeviceDetail, getDevice } from "#/lib/functions/facility";
import { pageHead } from "#/lib/seo";

import { CctvDeviceDetail } from "./-components/cctv-device";
import { DeviceShell, DeviceSidebar } from "./-components/device-details";
import { SensorDeviceDetail } from "./-components/sensor-device";

const REFRESH_INTERVAL_MS = 30_000;

export const Route = createFileRoute("/(platform)/device/$id/")({
  component: Page,
  head: () => pageHead("Device"),
  validateSearch: (search: Record<string, unknown>): { tab?: string } => ({
    tab: typeof search.tab === "string" ? search.tab : undefined,
  }),
});

function Page() {
  const { id: deviceId } = Route.useParams();
  const [device, setDevice] = useState<DeviceDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let isCanceled = false;

    async function load() {
      try {
        const result = await getDevice({ data: { id: deviceId } });
        if (isCanceled) return;
        setDevice(result);
        setError(null);
      } catch (error) {
        if (!isCanceled) setError(error instanceof Error ? error.message : "Unable to load the device.");
      }
    }

    void load();
    // The status follows the device while someone can see it. A failed refresh keeps what is on screen.
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, REFRESH_INTERVAL_MS);
    return () => {
      isCanceled = true;
      clearInterval(timer);
    };
  }, [deviceId, attempt]);

  const isCurrent = device?.id === deviceId;
  usePageTitle(isCurrent ? device.name : undefined);

  if (!isCurrent) {
    if (!error) return <Loading />;
    return (
      <LoadFailed
        message={error}
        onRetry={() => {
          setError(null);
          setAttempt((value) => value + 1);
        }}
        title="Device Unavailable"
      />
    );
  }

  switch (device.type) {
    case "CCTV":
      return <CctvDeviceDetail device={device} />;
    case "Sensor":
      return <SensorDeviceDetail device={device} />;
    default:
      return (
        <DeviceShell device={device}>
          <div className="mx-auto w-full max-w-2xl">
            <p className="mb-4 text-sm text-muted-foreground">
              This {device.type.toLowerCase()} is only drawn on the map. Nothing is measured or recorded for it.
            </p>
            <DeviceSidebar device={device} />
          </div>
        </DeviceShell>
      );
  }
}
