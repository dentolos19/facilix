import { PaperclipIcon } from "lucide-react";
import { useState } from "react";

import { severityStyle, StatusIcon } from "#/components/status-indicator";
import { Button } from "#/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "#/components/ui/empty";
import { ScrollArea } from "#/components/ui/scroll-area";
import { ToggleGroup, ToggleGroupItem } from "#/components/ui/toggle-group";
import { formatCount, formatRelative } from "#/lib/format";
import type { FacilityEventView } from "#/lib/functions/events";
import type { LogSeverity } from "#/lib/monitoring/logs";
import { isDeviceSelected, isEventSelected, type MonitoringSelection } from "#/lib/monitoring/selection";
import { cn } from "#/lib/utils";

const FILTERS: { id: LogSeverity | "all"; label: string }[] = [
  { id: "all", label: "All" },
  { id: "error", label: "Critical" },
  { id: "warn", label: "Warnings" },
];

/** What happened in the facility, newest first. Selecting an event shows its evidence. */
export function EventsPanel({
  events,
  isLoading,
  selection,
  onSelectEvent,
  onSelectDevice,
}: {
  events: FacilityEventView[];
  isLoading: boolean;
  selection: MonitoringSelection;
  onSelectEvent: (eventId: string) => void;
  onSelectDevice: (deviceId: string) => void;
}) {
  const [filter, setFilter] = useState<LogSeverity | "all">("all");
  const visible = filter === "all" ? events : events.filter((event) => event.severity === filter);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <ToggleGroup
        aria-label="Filter events"
        className="w-full shrink-0 border-b p-2"
        onValueChange={(value) => value && setFilter(value as LogSeverity | "all")}
        size="sm"
        spacing={1}
        type="single"
        value={filter}
      >
        {FILTERS.map(({ id, label }) => {
          const count = id === "all" ? events.length : events.filter((event) => event.severity === id).length;
          return (
            <ToggleGroupItem className="gap-1.5" key={id} value={id}>
              {label}
              <span className="text-muted-foreground tabular-nums">{count}</span>
            </ToggleGroupItem>
          );
        })}
      </ToggleGroup>

      <ScrollArea className="min-h-0 flex-1">
        {visible.length === 0 ? (
          <Empty className="border-0 py-10">
            <EmptyHeader>
              <EmptyTitle>
                {isLoading ? "Loading Events…" : filter === "all" ? "No Events Yet" : "Nothing Here"}
              </EmptyTitle>
              {isLoading ? null : (
                <EmptyDescription>
                  {filter === "all"
                    ? "Alerts and changes appear here while monitoring is on."
                    : `No ${filter === "error" ? "critical events" : "warnings"} in the latest events.`}
                </EmptyDescription>
              )}
            </EmptyHeader>
            {filter === "all" ? null : (
              <Button onClick={() => setFilter("all")} size="sm" variant="outline">
                Show All Events
              </Button>
            )}
          </Empty>
        ) : (
          <ul className="divide-y">
            {visible.map((event) => (
              <li key={event.id}>
                <EventRow
                  event={event}
                  isRelated={isDeviceSelected(selection, event.deviceId)}
                  isSelected={isEventSelected(selection, event.id)}
                  onSelect={() => onSelectEvent(event.id)}
                  onSelectDevice={() => (event.deviceId ? onSelectDevice(event.deviceId) : onSelectEvent(event.id))}
                />
              </li>
            ))}
          </ul>
        )}
      </ScrollArea>
    </div>
  );
}

function EventRow({
  event,
  isRelated,
  isSelected,
  onSelect,
  onSelectDevice,
}: {
  event: FacilityEventView;
  isRelated: boolean;
  isSelected: boolean;
  onSelect: () => void;
  onSelectDevice: () => void;
}) {
  const style = severityStyle(event.severity);
  return (
    <button
      aria-pressed={isSelected}
      className={cn(
        "relative flex w-full items-start gap-2.5 px-4 py-2.5 text-left outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
        isRelated && "bg-muted/60",
        isSelected && "bg-accent",
      )}
      onClick={onSelect}
      onDoubleClick={onSelectDevice}
      type="button"
    >
      {isSelected ? <span className="absolute inset-y-0 left-0 w-0.5 bg-foreground" /> : null}
      <StatusIcon className="mt-0.5" style={style} />
      <span className="min-w-0 flex-1">
        <span
          className={cn("line-clamp-2 text-sm leading-snug md:text-xs md:leading-snug", {
            "font-medium": event.severity !== "info",
          })}
        >
          <span className="sr-only">{style.label}: </span>
          {event.message}
        </span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          <span>
            {event.deviceName},{" "}
            <time dateTime={new Date(event.lastSeen).toISOString()}>{formatRelative(event.lastSeen)}</time>
          </span>
          {event.occurrenceCount > 1 ? <span>{formatCount(event.occurrenceCount, "time")}</span> : null}
          {event.attachments.length > 0 ? (
            <span className="inline-flex items-center gap-1">
              <PaperclipIcon aria-hidden className="size-3" />
              {formatCount(event.attachments.length, "file")}
            </span>
          ) : null}
        </span>
      </span>
    </button>
  );
}
