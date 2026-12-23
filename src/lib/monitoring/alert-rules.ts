import type { AlertRule, ComparisonOperator, ThresholdMode } from "./plugins";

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
