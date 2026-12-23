import type { FacilityProcessRow } from "#/lib/functions/facility-processes";

/** The steps of the Processor workflow, in the order they run. */
export const PROCESS_STEPS = [
  { id: "load-plugins", label: "Load Plugins" },
  { id: "load-metadata", label: "Read Recording" },
  { id: "load-previous-segment", label: "Compare With Previous Recording" },
  { id: "detect", label: "Detect People, Vehicles, and Objects" },
  { id: "analyze-segment", label: "Review Scene" },
  { id: "save-findings", label: "Save Findings" },
] as const;

export type StepState = "active" | "complete" | "failed" | "pending";

type ProcessProgress = Pick<FacilityProcessRow, "status" | "step">;

function stepIndex(step: string | null): number {
  // Each vision model has its own step, such as "detect-people-0".
  const id = step?.startsWith("detect-") ? "detect" : step;
  return PROCESS_STEPS.findIndex((item) => item.id === id);
}

export function processStepLabel(step: string | null): string {
  return PROCESS_STEPS[stepIndex(step)]?.label ?? "Waiting to Start";
}

export function processStepState({ status, step }: ProcessProgress, index: number): StepState {
  if (status === "complete") return "complete";
  const current = stepIndex(step);
  if (current < 0 || index > current) return "pending";
  if (index < current) return "complete";
  return status === "errored" || status === "terminated" ? "failed" : "active";
}

export function isProcessActive(status: FacilityProcessRow["status"]): boolean {
  return status === "queued" || status === "running" || status === "waiting" || status === "paused";
}
