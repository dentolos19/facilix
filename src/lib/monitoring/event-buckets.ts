import type { AnalyticsTimeRange } from "#/lib/functions/analytics";

export const HOUR_MS = 3_600_000;

/** How many events of each severity happened from `time`, in milliseconds since the epoch. */
export interface EventBucket {
  time: number;
  info: number;
  warn: number;
  error: number;
}

/**
 * Turns hourly counts, from one facility or several, into one point per hour or per day of the range. Quiet periods
 * become zeros, so a gap never looks like a trend, and days follow the viewer's time zone.
 */
export function toEventSeries(buckets: EventBucket[], range: AnalyticsTimeRange, now = new Date()): EventBucket[] {
  const start = new Date(now);
  const isHourly = range === "24h";
  if (isHourly) start.setMinutes(0, 0, 0);
  else start.setHours(0, 0, 0, 0);

  const length = isHourly ? 24 : range === "7d" ? 7 : 30;
  const series = Array.from({ length }, (_, index): EventBucket => {
    const time = new Date(start);
    // Dates move by calendar day, since a day is not always 24 hours long.
    if (isHourly) time.setTime(start.getTime() - (length - 1 - index) * HOUR_MS);
    else time.setDate(start.getDate() - (length - 1 - index));
    return { time: time.getTime(), info: 0, warn: 0, error: 0 };
  });

  for (const bucket of buckets) {
    const point = series.filter(({ time }) => time <= bucket.time).at(-1) ?? series[0];
    point.info += bucket.info;
    point.warn += bucket.warn;
    point.error += bucket.error;
  }
  return series;
}

/** Labels a point of {@link toEventSeries}. */
export function formatBucketTime(time: number, range: AnalyticsTimeRange): string {
  return range === "24h"
    ? new Date(time).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
    : new Date(time).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}
