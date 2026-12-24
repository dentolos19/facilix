import type { AlertRule, ComparisonOperator, CountThresholdAlertRule, ThresholdMode } from "./plugins";

const OPERATORS: Record<ComparisonOperator, string> = {
  eq: "Exactly",
  gt: "More than",
  gte: "At least",
  lt: "Fewer than",
  lte: "At most",
};

const COUNTED: Record<ThresholdMode, string> = {
  "max-per-frame": "in one frame",
  "total-detections": "across all frames",
  "unique-tracks": "in one recording",
};

/** Says in words what raises an alert, such as "At least 2 objects in one frame". */
export function describeAlertRule(rule: AlertRule): string {
  switch (rule.kind) {
    case "count-threshold": {
      const noun = rule.threshold === 1 ? "object" : "objects";
      return `${OPERATORS[rule.operator]} ${rule.threshold} ${noun} ${COUNTED[rule.thresholdMode]}`;
    }
    case "object-enters":
      return `Appears: ${rule.labels?.join(", ") || "any object"}`;
    case "object-leaves":
      return `Leaves: ${rule.labels?.join(", ") || "any object"}`;
    case "scene-match":
      return rule.description;
  }
}

/** How many objects a rule counts. A model without object tracking counts every detection as its own object. */
export function countDetections(detections: { frameIndex?: number; trackId?: string }[], mode: ThresholdMode): number {
  if (mode === "total-detections") return detections.length;
  if (mode === "unique-tracks") {
    const tracks = new Set(detections.flatMap(({ trackId }) => trackId ?? []));
    return tracks.size > 0 ? tracks.size : detections.length;
  }

  const frameCounts = new Map<number, number>();
  for (const { frameIndex = 0 } of detections) frameCounts.set(frameIndex, (frameCounts.get(frameIndex) ?? 0) + 1);
  return Math.max(0, ...frameCounts.values());
}

export function evaluateCountThreshold(
  detections: { frameIndex?: number; trackId?: string }[],
  { operator, threshold, thresholdMode }: CountThresholdAlertRule,
): { count: number; exceeded: boolean } {
  const count = countDetections(detections, thresholdMode);
  const exceeded = {
    eq: count === threshold,
    gt: count > threshold,
    gte: count >= threshold,
    lt: count < threshold,
    lte: count <= threshold,
  }[operator];
  return { count, exceeded };
}

export function evaluateTransition(
  currentCount: number,
  previousCount: number | null,
  kind: "object-enters" | "object-leaves",
): boolean {
  if (previousCount === null) return false;
  if (kind === "object-enters") return previousCount === 0 && currentCount > 0;
  return previousCount > 0 && currentCount === 0;
}

/** Counts the detections with one of `labels`, or all of them when there are none to look for. */
export function countForLabels(counts: Record<string, number>, labels: string[] = []): number {
  const wanted = new Set(labels.map((label) => label.toLowerCase()));
  return Object.entries(counts)
    .filter(([label]) => wanted.size === 0 || wanted.has(label.toLowerCase()))
    .reduce((total, [, count]) => total + count, 0);
}

export function isCooldownElapsed(lastEmittedAt: string | undefined, cooldownSec: number, now: Date): boolean {
  const previousTime = Date.parse(lastEmittedAt ?? "");
  if (!Number.isFinite(previousTime)) return true;
  return now.getTime() - previousTime >= Math.max(0, cooldownSec) * 1000;
}
