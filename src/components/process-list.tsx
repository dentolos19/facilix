import { CheckIcon, CircleIcon, Loader2Icon, OctagonXIcon } from "lucide-react";

import { PROCESS_STATUS, StatusBadge } from "#/components/status-indicator";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "#/components/ui/accordion";
import { formatDateTime, formatDuration } from "#/lib/format";
import type { FacilityProcessRow } from "#/lib/functions/facility-processes";
import { PROCESS_STEPS, processStepLabel, processStepState, type StepState } from "#/lib/monitoring/process-steps";
import { cn } from "#/lib/utils";

const STEP_MARKERS: Record<StepState, { className: string; icon: typeof CheckIcon; label: string }> = {
  active: { className: "animate-spin text-info", icon: Loader2Icon, label: "Running" },
  complete: { className: "text-ok", icon: CheckIcon, label: "Done" },
  failed: { className: "text-destructive", icon: OctagonXIcon, label: "Failed" },
  pending: { className: "text-muted-foreground/50", icon: CircleIcon, label: "Waiting" },
};

function processDuration(process: FacilityProcessRow): string {
  const start = new Date(process.startedAt ?? process.createdAt).getTime();
  const end = process.completedAt ? new Date(process.completedAt).getTime() : Date.now();
  return formatDuration((end - start) / 1000);
}

function StepList({ process }: { process: FacilityProcessRow }) {
  return (
    <ol className="flex flex-col gap-2">
      {PROCESS_STEPS.map((step, index) => {
        const state = processStepState(process, index);
        const { className, icon: Icon, label } = STEP_MARKERS[state];
        return (
          <li className={cn("flex items-center gap-2", state === "pending" && "text-muted-foreground")} key={step.id}>
            <Icon aria-label={label} className={cn("size-4 shrink-0", className)} role="img" />
            {step.label}
          </li>
        );
      })}
    </ol>
  );
}

/** CCTV recordings on their way through analysis, each of which opens to show its steps, error, and result. */
export function ProcessList({ processes, showFacility }: { processes: FacilityProcessRow[]; showFacility?: boolean }) {
  return (
    <Accordion className="border-t" type="multiple">
      {processes.map((process) => (
        <AccordionItem key={process.id} value={process.id}>
          <AccordionTrigger className="min-h-12 items-center gap-3 rounded-none px-4 py-2.5 hover:bg-muted/60 hover:no-underline">
            <span className="grid min-w-0 flex-1 items-center gap-x-4 gap-y-0.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_9rem]">
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">{process.deviceName}</span>
                {showFacility ? (
                  <span className="block truncate text-xs font-normal text-muted-foreground">
                    {process.facilityName}
                  </span>
                ) : null}
              </span>
              <span className="truncate text-xs font-normal text-muted-foreground max-sm:hidden">
                {process.status === "complete" ? "All steps finished" : processStepLabel(process.step)}
              </span>
              <span className="text-xs font-normal text-muted-foreground tabular-nums">
                {formatDateTime(process.createdAt)}, {processDuration(process)}
              </span>
            </span>
            <StatusBadge style={PROCESS_STATUS[process.status]} />
          </AccordionTrigger>
          <AccordionContent className="flex flex-col gap-4 px-4 pt-1 pb-4">
            {process.error ? (
              <p className="border border-destructive/30 bg-destructive/10 px-3 py-2 text-destructive">
                {process.error.message || process.error.name}
              </p>
            ) : null}
            <div className="grid gap-4 sm:grid-cols-2">
              <StepList process={process} />
              <dl className="grid content-start gap-x-4 gap-y-2 text-muted-foreground *:min-w-0 [&_dd]:text-foreground">
                <div>
                  <dt>Duration</dt>
                  <dd>{processDuration(process)}</dd>
                </div>
                {process.attempt && process.attempt > 1 ? (
                  <div>
                    <dt>Attempts</dt>
                    <dd>{process.attempt}</dd>
                  </div>
                ) : null}
                <div>
                  <dt>Process ID</dt>
                  <dd className="font-mono break-all">{process.id}</dd>
                </div>
                <div>
                  <dt>Recording ID</dt>
                  <dd className="font-mono break-all">{process.segmentId}</dd>
                </div>
              </dl>
            </div>
            {process.output ? (
              <details>
                <summary className="flex min-h-9 cursor-pointer items-center font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11">
                  Show Raw Result
                </summary>
                <pre className="max-h-64 overflow-auto bg-muted p-3 font-mono text-xs leading-relaxed" tabIndex={0}>
                  {JSON.stringify(process.output, null, 2)}
                </pre>
              </details>
            ) : null}
          </AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  );
}
