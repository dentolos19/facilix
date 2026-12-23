import { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";

import { SEVERITY, TONE_COLOR } from "#/components/status-indicator";
import {
  type ChartConfig,
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from "#/components/ui/chart";
import type { AnalyticsTimeRange } from "#/lib/functions/analytics";
import { type EventBucket, formatBucketTime, toEventSeries } from "#/lib/monitoring/event-buckets";

const CONFIG = {
  error: { color: TONE_COLOR.critical, label: SEVERITY.error.label },
  warn: { color: TONE_COLOR.warning, label: SEVERITY.warn.label },
  info: { label: SEVERITY.info.label, theme: { dark: "var(--chart-3)", light: "var(--chart-1)" } },
} satisfies ChartConfig;

const SERIES = Object.keys(CONFIG) as Array<keyof typeof CONFIG>;

/** How many events of each severity happened over the range, with the most urgent at the base. */
export function EventChart({ buckets, range }: { buckets: EventBucket[]; range: AnalyticsTimeRange }) {
  const series = useMemo(() => toEventSeries(buckets, range), [buckets, range]);

  if (buckets.length === 0) {
    return (
      <p className="flex h-56 items-center justify-center text-muted-foreground xl:h-80">No events in this period.</p>
    );
  }

  return (
    <ChartContainer className="aspect-auto h-56 w-full xl:h-80" config={CONFIG}>
      <BarChart accessibilityLayer barCategoryGap="15%" data={series} margin={{ bottom: 0, left: 0, right: 0, top: 8 }}>
        <CartesianGrid vertical={false} />
        <XAxis
          axisLine={false}
          dataKey="time"
          minTickGap={24}
          tickFormatter={(time) => formatBucketTime(time, range)}
          tickLine={false}
          tickMargin={8}
        />
        <YAxis allowDecimals={false} axisLine={false} tickLine={false} tickMargin={4} width={32} />
        <ChartTooltip
          content={
            <ChartTooltipContent
              labelFormatter={(_, payload) => formatBucketTime(payload[0]?.payload.time ?? 0, range)}
            />
          }
        />
        <ChartLegend content={<ChartLegendContent />} itemSorter={null} />
        {SERIES.map((key) => (
          <Bar dataKey={key} fill={`var(--color-${key})`} isAnimationActive={false} key={key} stackId="events" />
        ))}
      </BarChart>
    </ChartContainer>
  );
}
