import { Link } from "@tanstack/react-router";
import { ChevronRightIcon } from "lucide-react";

import { severityStyle, StatusIcon } from "#/components/status-indicator";
import { formatRelative } from "#/lib/format";
import type { RecentAlert } from "#/lib/functions/analytics";

interface AlertItemProps {
  alert: RecentAlert;
  facilityId: string;
  /** Named when the list covers more than one facility. */
  facilityName?: string;
}

/** One event in a list, which opens the event with its evidence on the facility map. */
export function AlertItem({ alert, facilityId, facilityName }: AlertItemProps) {
  const style = severityStyle(alert.severity);
  const source = [facilityName, alert.deviceName].filter(Boolean).join(", ");

  return (
    <Link
      className="group flex min-h-12 items-start gap-3 px-4 py-2.5 outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      params={{ id: facilityId }}
      search={{ event: alert.id }}
      to="/facility/$id"
    >
      <StatusIcon className="mt-0.5" style={style} />
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-sm leading-snug font-medium">
          <span className="sr-only">{style.label}: </span>
          {alert.message}
        </span>
        <span className="mt-0.5 block text-xs text-muted-foreground">
          {source ? `${source}, ` : null}
          <time className="whitespace-nowrap" dateTime={alert.createdAt}>
            {formatRelative(alert.createdAt)}
          </time>
        </span>
      </span>
      <ChevronRightIcon
        aria-hidden
        className="mt-0.5 size-4 shrink-0 text-muted-foreground group-hover:text-foreground"
      />
    </Link>
  );
}
