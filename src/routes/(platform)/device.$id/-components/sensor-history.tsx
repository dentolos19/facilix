import { useCallback, useEffect, useState } from "react";
import { CartesianGrid, Line, LineChart, ReferenceLine, XAxis, YAxis } from "recharts";

import { TONE_COLOR } from "#/components/status-indicator";
import { Button } from "#/components/ui/button";
import { type ChartConfig, ChartContainer, ChartTooltip, ChartTooltipContent } from "#/components/ui/chart";
import { Skeleton } from "#/components/ui/skeleton";
import { formatDateTime, formatMeasurement } from "#/lib/format";
import { getSensorHistory } from "#/lib/functions/sensors";
import { HISTORY_MS, type HistoryPoint, withGaps } from "#/lib/monitoring/sensor-history";

const REFRESH_INTERVAL_MS = 60_000;
const TICK_HOURS = 6;
const CONFIG = { value: { color: "var(--foreground)", label: "Highest" } } satisfies ChartConfig;

/** Every sixth hour of the viewer's day, such as midnight, 6 AM, noon, and 6 PM. */
function hourTicks(start: number, end: number): number[] {
  const tick = new Date(start);
  tick.setHours(Math.ceil((tick.getHours() + 1) / TICK_HOURS) * TICK_HOURS, 0, 0, 0);
  const ticks: number[] = [];
  for (; tick.getTime() < end; tick.setHours(tick.getHours() + TICK_HOURS)) ticks.push(tick.getTime());
  return ticks;
}

interface SensorHistoryProps {
  deviceId: string;
  facilityId: string;
  /** Drawn as a line when it is above zero. */
  threshold: number;
  unit: string;
}

/** A sensor's readings over the last day, against its limit. */
export function SensorHistory({ deviceId, facilityId, threshold, unit }: SensorHistoryProps) {
  const [history, setHistory] = useState<{ loadedAt: number; points: HistoryPoint[] } | null>(null);
  const [hasFailed, setHasFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      const points = await getSensorHistory({ data: { deviceId, facilityId } });
      setHistory({ loadedAt: Date.now(), points });
      setHasFailed(false);
    } catch {
      setHasFailed(true);
    }
  }, [deviceId, facilityId]);

  useEffect(() => {
    void Promise.resolve().then(load);
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, REFRESH_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [load]);

  if (!history) {
    if (!hasFailed) return <Skeleton className="h-56 w-full" />;
    return (
      <div className="flex h-56 flex-col items-center justify-center gap-3 text-xs text-muted-foreground">
        Unable to load the readings.
        <Button onClick={() => void load()} size="sm" variant="outline">
          Try Again
        </Button>
      </div>
    );
  }

  if (history.points.length === 0) {
    return (
      <p className="flex h-56 items-center justify-center text-xs text-muted-foreground">
        No readings in the last 24 hours.
      </p>
    );
  }

  const start = history.loadedAt - HISTORY_MS;

  return (
    <ChartContainer className="aspect-auto h-56 w-full" config={CONFIG}>
      <LineChart accessibilityLayer data={withGaps(history.points)} margin={{ bottom: 0, left: 0, right: 8, top: 8 }}>
        <CartesianGrid vertical={false} />
        <XAxis
          axisLine={false}
          dataKey="time"
          domain={[start, history.loadedAt]}
          minTickGap={24}
          scale="time"
          tickFormatter={(time) => new Date(time).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}
          tickLine={false}
          tickMargin={8}
          ticks={hourTicks(start, history.loadedAt)}
          type="number"
        />
        <YAxis
          axisLine={false}
          domain={["auto", "auto"]}
          tickFormatter={(value) => formatMeasurement(value, null)}
          tickLine={false}
          tickMargin={4}
          width={44}
        />
        <ChartTooltip
          content={
            <ChartTooltipContent
              formatter={(value) => (
                <span className="font-mono tabular-nums">{formatMeasurement(Number(value), unit)}</span>
              )}
              hideIndicator
              labelFormatter={(_, payload) => formatDateTime(payload[0]?.payload.time ?? 0)}
            />
          }
        />
        {threshold > 0 ? (
          <ReferenceLine ifOverflow="extendDomain" stroke={TONE_COLOR.warning} strokeDasharray="4 4" y={threshold} />
        ) : null}
        <Line
          dataKey="value"
          dot={history.points.length < 8}
          isAnimationActive={false}
          stroke="var(--color-value)"
          strokeWidth={1.5}
          type="linear"
        />
      </LineChart>
    </ChartContainer>
  );
}
