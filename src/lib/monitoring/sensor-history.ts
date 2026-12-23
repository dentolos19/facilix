export const HISTORY_MS = 24 * 3_600_000;
/** One point per step. Longer than most poll intervals, so a working sensor leaves no holes. */
export const HISTORY_STEP_MS = 15 * 60_000;
/** The slowest sensors report hourly, so only a longer silence is a gap. */
const MAX_GAP_MS = 75 * 60_000;

export interface HistoryPoint {
  /** The start of the step, in milliseconds since the epoch. */
  time: number;
  value: number;
}

/** Adds an empty point to every long silence, so a chart shows a gap and never draws a line across it. */
export function withGaps(points: HistoryPoint[]): { time: number; value: number | null }[] {
  return points.flatMap((point, index) => {
    const previous = points[index - 1];
    if (!previous || point.time - previous.time <= MAX_GAP_MS) return [point];
    return [{ time: previous.time + HISTORY_STEP_MS, value: null }, point];
  });
}
