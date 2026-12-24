import { BatteryIcon, SignalIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { DeviceStatusBadge } from "#/components/status-indicator";
import { Button } from "#/components/ui/button";
import { Skeleton } from "#/components/ui/skeleton";
import type { SensorReading as SensorReadingRow } from "#/lib/database/schema";
import { formatExact, formatMeasurement, formatRelativeInline } from "#/lib/format";
import { getLatestSensorReading } from "#/lib/functions/sensors";
import { isAboveThreshold } from "#/lib/monitoring/thresholds";
import { cn } from "#/lib/utils";

const MIN_REFRESH_SEC = 5;
const DEFAULT_REFRESH_SEC = 30;

interface LatestReading {
  hasFailed: boolean;
  isLoading: boolean;
  reading: SensorReadingRow | null;
  retry: () => void;
}

/** The newest reading of a sensor, loaded again as often as the sensor is checked. */
export function useLatestReading(facilityId: string, deviceId: string, pollInterval: unknown): LatestReading {
  const [state, setState] = useState<{ deviceId: string; hasFailed: boolean; reading: SensorReadingRow | null }>();
  const [attempt, setAttempt] = useState(0);
  // The editor stores whatever was typed, so an empty or tiny interval must not turn into a request loop.
  const refreshMs = Math.max(MIN_REFRESH_SEC, Number(pollInterval) || DEFAULT_REFRESH_SEC) * 1000;

  useEffect(() => {
    let isCanceled = false;
    const refresh = async () => {
      try {
        const reading = await getLatestSensorReading({ data: { deviceId, facilityId } });
        if (!isCanceled) setState({ deviceId, hasFailed: false, reading });
      } catch {
        // The last reading stays on screen with its time, and the next refresh may work.
        if (!isCanceled) {
          setState((current) => ({
            deviceId,
            hasFailed: true,
            reading: current?.deviceId === deviceId ? current.reading : null,
          }));
        }
      }
    };
    void refresh();
    const timer = setInterval(() => void refresh(), refreshMs);
    return () => {
      isCanceled = true;
      clearInterval(timer);
    };
  }, [attempt, deviceId, facilityId, refreshMs]);

  const isCurrent = state?.deviceId === deviceId;
  return {
    hasFailed: isCurrent && state.hasFailed,
    isLoading: !isCurrent,
    reading: isCurrent ? state.reading : null,
    retry: () => setAttempt((value) => value + 1),
  };
}

type Measurement = Pick<
  SensorReadingRow,
  "batteryPct" | "secondaryUnit" | "secondaryValue" | "signalRssiDbm" | "unit" | "value"
> & { timestamp: Date | string };

interface SensorReadingProps extends Partial<Omit<LatestReading, "reading">> {
  reading: Measurement | null;
  /** Turn off where the status already stands above the reading. */
  showStatus?: boolean;
  size?: "default" | "lg";
  status: string;
  threshold: unknown;
}

export function SensorReading({
  hasFailed,
  isLoading,
  reading,
  retry,
  showStatus = true,
  size = "default",
  status,
  threshold,
}: SensorReadingProps) {
  if (isLoading) return <Skeleton className={size === "lg" ? "h-28 w-full" : "h-20 w-full"} />;

  if (!reading) {
    return (
      <div className="flex flex-col items-start gap-2 text-sm text-muted-foreground md:text-xs">
        <p>
          {hasFailed
            ? "Unable to load the reading."
            : status === "error"
              ? "This sensor is not answering. Check its power, network, and address."
              : "No readings yet. Start monitoring to collect them."}
        </p>
        {hasFailed ? (
          <Button onClick={retry} size="sm" variant="outline">
            Try Again
          </Button>
        ) : null}
      </div>
    );
  }

  const isCurrent = !["error", "offline", "unknown", "unmonitored"].includes(status);
  const limit = Number(threshold);

  return (
    <div className="flex flex-col gap-3">
      <div>
        <p
          className={cn(
            "font-heading font-semibold tracking-tight tabular-nums",
            size === "lg" ? "text-5xl" : "text-3xl",
            !isCurrent && "text-muted-foreground",
          )}
        >
          {formatMeasurement(reading.value, reading.unit)}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          {isCurrent ? "Measured " : "Last reading "}
          <time dateTime={new Date(reading.timestamp).toISOString()} title={formatExact(reading.timestamp)}>
            {formatRelativeInline(reading.timestamp)}
          </time>
          {limit > 0
            ? `, ${isAboveThreshold(reading.value, limit) ? "above" : "within"} the ${formatMeasurement(limit, reading.unit)} limit`
            : null}
        </p>
        {reading.secondaryValue === null ? null : (
          <p className="mt-1 text-xs text-muted-foreground">
            Also reads {formatMeasurement(reading.secondaryValue, reading.secondaryUnit)}
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
        {showStatus ? <DeviceStatusBadge status={status} /> : null}
        {reading.batteryPct === null ? null : (
          <span className="inline-flex items-center gap-1">
            <BatteryIcon aria-hidden className="size-4" />
            Battery {Math.round(reading.batteryPct)}%
          </span>
        )}
        {reading.signalRssiDbm === null ? null : (
          <span className="inline-flex items-center gap-1">
            <SignalIcon aria-hidden className="size-4" />
            Signal {reading.signalRssiDbm} dBm
          </span>
        )}
      </div>
      {hasFailed ? <p className="text-xs text-muted-foreground">Unable to refresh. Trying again soon.</p> : null}
    </div>
  );
}
