import { ChevronDownIcon, FileTextIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { DetailList } from "#/components/detail-list";
import { StateMessage } from "#/components/state-message";
import { severityStyle, StatusIcon } from "#/components/status-indicator";
import { Button } from "#/components/ui/button";
import { Skeleton } from "#/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "#/components/ui/toggle-group";
import { formatClock, formatDay, formatExact } from "#/lib/format";
import type { FacilityEventRow } from "#/lib/functions/events";
import { eventDataRows } from "#/lib/monitoring/event-data";
import { logTypeLabel } from "#/lib/monitoring/event-types";

type LoggedEvent = FacilityEventRow & { deviceName?: string };

const PAGE_SIZE = 100;

type Filter = LoggedEvent["severity"] | "all";

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "error", label: "Critical" },
  { id: "warn", label: "Warnings" },
  { id: "info", label: "Info" },
];

function matching(events: LoggedEvent[], filter: Filter): LoggedEvent[] {
  return filter === "all" ? events : events.filter(({ severity }) => severity === filter);
}

interface EventLogProps {
  /** Loads the newest events. Keep it stable, because a new function loads again. */
  load: () => Promise<LoggedEvent[]>;
  emptyMessage: string;
}

/** The newest events of a facility or a device, each with its data on demand. */
export function EventLog({ load, emptyMessage }: EventLogProps) {
  const [events, setEvents] = useState<LoggedEvent[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [filter, setFilter] = useState<Filter>("all");
  const visible = matching(events, filter);

  useEffect(() => {
    let isCanceled = false;

    async function refresh() {
      setIsLoading(true);
      setError(null);
      try {
        const rows = await load();
        if (!isCanceled) setEvents(rows);
      } catch (error) {
        if (!isCanceled) setError(error instanceof Error ? error.message : "Unable to load the logs.");
      } finally {
        if (!isCanceled) setIsLoading(false);
      }
    }

    void refresh();
    return () => {
      isCanceled = true;
    };
  }, [load, attempt]);

  if (isLoading) {
    return (
      <div aria-label="Loading the logs" className="flex flex-col gap-px" role="status">
        {Array.from({ length: 8 }, (_, index) => (
          <Skeleton className="h-14 w-full" key={index} />
        ))}
      </div>
    );
  }

  if (error || events.length === 0) {
    return (
      <StateMessage
        action={
          error ? (
            <Button onClick={() => setAttempt((value) => value + 1)} size="sm" variant="outline">
              Try Again
            </Button>
          ) : null
        }
        description={error ?? emptyMessage}
        icon={FileTextIcon}
        title={error ? "Logs Unavailable" : "No Logs Yet"}
      />
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <ToggleGroup
        aria-label="Filter by severity"
        className="flex-wrap"
        onValueChange={(value) => value && setFilter(value as Filter)}
        size="sm"
        spacing={1}
        type="single"
        value={filter}
      >
        {FILTERS.map(({ id, label }) => (
          <ToggleGroupItem className="gap-1.5" key={id} value={id}>
            {label}
            <span className="text-muted-foreground tabular-nums">{matching(events, id).length}</span>
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {visible.length > 0 ? (
        <div className="border">
          <EventRows events={visible} key={filter} />
        </div>
      ) : (
        <StateMessage
          action={
            <Button onClick={() => setFilter("all")} size="sm" variant="outline">
              Show All Logs
            </Button>
          }
          description="None of the latest logs have this severity."
          icon={FileTextIcon}
          title="Nothing Here"
        />
      )}
    </div>
  );
}

/** Events in full, newest first, under the day they happened. A row with recorded data opens to show it. */
export function EventRows({ events }: { events: LoggedEvent[] }) {
  const [limit, setLimit] = useState(PAGE_SIZE);
  const days = new Map<string, LoggedEvent[]>();
  for (const event of events.slice(0, limit)) {
    const day = formatDay(event.createdAt);
    days.set(day, [...(days.get(day) ?? []), event]);
  }
  return (
    <>
      {[...days].map(([day, dayEvents]) => (
        <section aria-label={day} className="border-b last:border-b-0" key={day}>
          <h3 className="sticky top-0 z-10 border-b bg-muted px-4 py-2 text-xs font-medium">{day}</h3>
          <ul className="divide-y">
            {dayEvents.map((event) => (
              <li key={event.id}>
                <LogRow event={event} />
              </li>
            ))}
          </ul>
        </section>
      ))}
      {events.length > limit ? (
        <div className="flex items-center justify-center gap-3 border-t p-3 text-xs text-muted-foreground">
          {limit.toLocaleString()} of {events.length.toLocaleString()} shown
          <Button onClick={() => setLimit(limit + PAGE_SIZE)} size="sm" variant="outline">
            Show More
          </Button>
        </div>
      ) : null}
    </>
  );
}

function LogRow({ event }: { event: LoggedEvent }) {
  const [isOpen, setIsOpen] = useState(false);
  const style = severityStyle(event.severity);
  const rows = eventDataRows(event.data);

  const summary = (
    <>
      <StatusIcon aria-label={style.label} className="mt-0.5" style={style} />
      <span className="min-w-0 flex-1">
        <span className="block text-sm leading-snug wrap-anywhere">{event.message}</span>
        <span className="mt-0.5 block text-xs text-muted-foreground">
          {[logTypeLabel(event.type), event.deviceName].filter(Boolean).join(", ")},{" "}
          <time
            className="whitespace-nowrap"
            dateTime={new Date(event.createdAt).toISOString()}
            title={formatExact(event.createdAt)}
          >
            {formatClock(event.createdAt)}
          </time>
        </span>
      </span>
    </>
  );

  if (rows.length === 0) return <div className="flex min-h-12 gap-3 px-4 py-2.5">{summary}</div>;

  return (
    <>
      <button
        aria-expanded={isOpen}
        className="flex min-h-12 w-full gap-3 px-4 py-2.5 text-left outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        onClick={() => setIsOpen(!isOpen)}
        type="button"
      >
        {summary}
        <ChevronDownIcon
          aria-hidden
          className={`mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none ${isOpen ? "rotate-180" : ""}`}
        />
      </button>
      {isOpen ? (
        <DetailList
          className="mx-4 mb-3 bg-muted/50 p-3 sm:ml-11"
          rows={[...rows, { isCode: true, label: "Event Type", value: event.type }]}
        />
      ) : null}
    </>
  );
}
