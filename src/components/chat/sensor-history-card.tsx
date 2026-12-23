import { Link } from "@tanstack/react-router";
import { ActivityIcon } from "lucide-react";
import { Line, LineChart, YAxis } from "recharts";

import { ChatCardEmpty, ChatCardList } from "#/components/chat/chat-card";
import { ChartContainer } from "#/components/ui/chart";
import type { UiSensorHistory, UiSensorHistoryEntry } from "#/lib/chat/ui";
import { formatLabel, formatMeasurement, formatRelativeInline } from "#/lib/format";

const LIMIT = 6;
const CONFIG = { value: { color: "var(--foreground)", label: "Value" } };

export function SensorHistoryCard({ data }: { data: UiSensorHistory }) {
  if (data.readings.length === 0) return <ChatCardEmpty icon={ActivityIcon}>No readings match.</ChatCardEmpty>;

  const byDevice = new Map<string, UiSensorHistoryEntry[]>();
  for (const reading of data.readings) {
    byDevice.set(reading.deviceId, [...(byDevice.get(reading.deviceId) ?? []), reading]);
  }
  // The newest reading comes first.
  const sensors = [...byDevice].map(([id, readings]) => ({
    highest: Math.max(...readings.map((reading) => reading.value)),
    id,
    latest: readings[0],
    lowest: Math.min(...readings.map((reading) => reading.value)),
    readings: [...readings].reverse(),
  }));

  return (
    <ChatCardList
      items={sensors}
      limit={LIMIT}
      renderItem={({ highest, id, latest, lowest, readings }) => (
        <Link
          className="flex min-h-12 flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          params={{ id }}
          to="/device/$id"
        >
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{latest.deviceName}</span>
            <span className="block text-xs text-muted-foreground">
              {formatLabel(latest.sensorType)}, {formatRelativeInline(latest.timestamp)}
            </span>
          </span>
          {readings.length > 1 ? (
            <ChartContainer aria-hidden className="aspect-auto h-9 w-16 @md/chat:w-28" config={CONFIG}>
              <LineChart accessibilityLayer={false} data={readings} margin={{ bottom: 2, left: 2, right: 2, top: 2 }}>
                <YAxis domain={["dataMin", "dataMax"]} hide />
                <Line
                  dataKey="value"
                  dot={false}
                  isAnimationActive={false}
                  stroke="var(--color-value)"
                  strokeWidth={1.5}
                  type="linear"
                />
              </LineChart>
            </ChartContainer>
          ) : null}
          <span className="text-right">
            <span className="block text-sm font-medium tabular-nums">
              {formatMeasurement(latest.value, latest.unit)}
            </span>
            {highest > lowest ? (
              <span className="block text-xs text-muted-foreground tabular-nums">
                {formatMeasurement(lowest, latest.unit)} to {formatMeasurement(highest, latest.unit)}
              </span>
            ) : null}
          </span>
        </Link>
      )}
    />
  );
}
