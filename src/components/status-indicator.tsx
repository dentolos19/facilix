import {
  ActivityIcon,
  BatteryWarningIcon,
  BellRingIcon,
  CircleCheckIcon,
  CircleDashedIcon,
  CircleHelpIcon,
  CirclePauseIcon,
  CircleSlashIcon,
  CircleStopIcon,
  ClockIcon,
  InfoIcon,
  Loader2Icon,
  type LucideIcon,
  OctagonAlertIcon,
  OctagonXIcon,
  TriangleAlertIcon,
  UnplugIcon,
} from "lucide-react";

import type { FacilityProcessStatus } from "#/lib/functions/facility-processes";
import type { DeviceStatus } from "#/lib/monitoring/device-status";
import type { LogSeverity } from "#/lib/monitoring/event-types";
import type { OverallStatus } from "#/lib/monitoring/health";
import type { MonitoringStatus } from "#/lib/monitoring/types";
import { cn } from "#/lib/utils";

export type StatusTone = "critical" | "info" | "neutral" | "ok" | "warning";

/** How one status looks everywhere. The icon and the label carry the meaning, and the color only repeats it. */
export interface StatusStyle {
  icon: LucideIcon;
  isBusy?: boolean;
  label: string;
  tone: StatusTone;
}

export const TONE_TEXT: Record<StatusTone, string> = {
  critical: "text-destructive",
  info: "text-info",
  neutral: "text-muted-foreground",
  ok: "text-ok",
  warning: "text-warning",
};

const TONE_BADGE: Record<StatusTone, string> = {
  critical: "border-destructive/30 bg-destructive/10",
  info: "border-info/30 bg-info/10",
  neutral: "border-border bg-muted/50",
  ok: "border-ok/30 bg-ok/10",
  warning: "border-warning/30 bg-warning/10",
};

const TONE_TINT: Record<StatusTone, string> = {
  critical: "bg-destructive/10",
  info: "bg-info/10",
  neutral: "bg-muted/50",
  ok: "bg-ok/10",
  warning: "bg-warning/10",
};

/** The CSS color of a tone, for charts, maps, and other drawings. */
export const TONE_COLOR: Record<StatusTone, string> = {
  critical: "var(--destructive)",
  info: "var(--info)",
  neutral: "var(--muted-foreground)",
  ok: "var(--ok)",
  warning: "var(--warning)",
};

/** Sorts what is most urgent first. */
export const TONE_ORDER: Record<StatusTone, number> = { critical: 0, warning: 1, info: 2, neutral: 3, ok: 4 };

export const DEVICE_STATUS: Record<DeviceStatus, StatusStyle> = {
  alert: { icon: BellRingIcon, label: "Above Threshold", tone: "warning" },
  degraded: { icon: BatteryWarningIcon, label: "Degraded", tone: "warning" },
  error: { icon: OctagonXIcon, label: "Fault", tone: "critical" },
  offline: { icon: UnplugIcon, label: "Offline", tone: "critical" },
  online: { icon: CircleCheckIcon, label: "Online", tone: "ok" },
  unknown: { icon: CircleDashedIcon, label: "No Data", tone: "neutral" },
  unmonitored: { icon: CirclePauseIcon, label: "Not Monitored", tone: "neutral" },
};

export const FACILITY_STATUS: Record<OverallStatus, StatusStyle> = {
  attention: { icon: TriangleAlertIcon, label: "Attention", tone: "warning" },
  critical: { icon: OctagonAlertIcon, label: "Critical", tone: "critical" },
  normal: { icon: CircleCheckIcon, label: "Normal", tone: "ok" },
  unknown: { icon: CircleDashedIcon, label: "No Data", tone: "neutral" },
  unmonitored: { icon: CirclePauseIcon, label: "Not Monitored", tone: "neutral" },
};

export const MONITORING_STATUS: Record<MonitoringStatus, StatusStyle> = {
  error: { icon: OctagonXIcon, label: "Monitoring Failed", tone: "critical" },
  running: { icon: ActivityIcon, label: "Monitoring On", tone: "ok" },
  starting: { icon: Loader2Icon, isBusy: true, label: "Starting…", tone: "info" },
  stopped: { icon: CirclePauseIcon, label: "Monitoring Off", tone: "neutral" },
  stopping: { icon: Loader2Icon, isBusy: true, label: "Stopping…", tone: "info" },
};

export const PROCESS_STATUS: Record<FacilityProcessStatus, StatusStyle> = {
  complete: { icon: CircleCheckIcon, label: "Complete", tone: "ok" },
  errored: { icon: OctagonXIcon, label: "Failed", tone: "critical" },
  paused: { icon: CirclePauseIcon, label: "Paused", tone: "warning" },
  queued: { icon: ClockIcon, label: "Queued", tone: "neutral" },
  running: { icon: Loader2Icon, isBusy: true, label: "Running", tone: "info" },
  terminated: { icon: CircleStopIcon, label: "Stopped", tone: "neutral" },
  unknown: { icon: CircleHelpIcon, label: "Unknown", tone: "neutral" },
  waiting: { icon: ClockIcon, label: "Waiting", tone: "neutral" },
};

export const SEVERITY: Record<LogSeverity, StatusStyle> = {
  error: { icon: OctagonAlertIcon, label: "Critical", tone: "critical" },
  info: { icon: InfoIcon, label: "Info", tone: "info" },
  warn: { icon: TriangleAlertIcon, label: "Warning", tone: "warning" },
};

const UNRECOGNIZED: StatusStyle = { icon: CircleSlashIcon, label: "Unknown", tone: "neutral" };

export function deviceStatusStyle(status: string): StatusStyle {
  return DEVICE_STATUS[status as DeviceStatus] ?? UNRECOGNIZED;
}

export function severityStyle(severity: string): StatusStyle {
  return SEVERITY[severity as LogSeverity] ?? SEVERITY.info;
}

interface StatusProps {
  className?: string;
  style: StatusStyle;
}

/** The status icon alone, for places where a label stands beside it or is given as `aria-label`. */
export function StatusIcon({ style, className, ...props }: StatusProps & Omit<React.ComponentProps<"svg">, "style">) {
  const Icon = style.icon;
  return (
    <Icon
      aria-hidden={props["aria-label"] ? undefined : true}
      className={cn("size-4 shrink-0", TONE_TEXT[style.tone], style.isBusy && "animate-spin", className)}
      role={props["aria-label"] ? "img" : undefined}
      {...props}
    />
  );
}

export function StatusBadge({ style, className }: StatusProps) {
  return (
    <span
      className={cn(
        "inline-flex h-5 shrink-0 items-center gap-1 rounded-none border px-1.5 text-[11px] leading-none font-medium whitespace-nowrap",
        TONE_BADGE[style.tone],
        TONE_TEXT[style.tone],
        className,
      )}
    >
      <StatusIcon className="size-3" style={style} />
      {style.label}
    </span>
  );
}

export function DeviceStatusBadge({ status, className }: { status: string; className?: string }) {
  return <StatusBadge className={className} style={deviceStatusStyle(status)} />;
}

/** A severity as a small word in its color, for feeds where an icon on every row would be too much. */
export function SeverityLabel({ severity }: { severity: string }) {
  const { label, tone } = severityStyle(severity);
  return (
    <span
      className={cn("px-1 py-0.5 text-[11px] leading-none font-medium uppercase", TONE_TINT[tone], TONE_TEXT[tone])}
    >
      {label}
    </span>
  );
}
