import { useState } from "react";

import { SeverityLabel } from "#/components/status-indicator";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "#/components/ui/empty";
import { ScrollArea } from "#/components/ui/scroll-area";
import { formatClock, formatCount, formatDay, formatExact } from "#/lib/format";
import type { Incident } from "#/lib/monitoring/incidents";
import { isDeviceSelected, isEventSelected, type MonitoringSelection } from "#/lib/monitoring/selection";
import { cn } from "#/lib/utils";

import { PanelHeading } from "./details-panel";

/** What happened in the facility, newest first. Selecting an event shows its evidence. */
export function EventsPanel({
  events,
  isLoading,
  selection,
  onHoverDevice,
  onSelectEvent,
  onSelectDevice,
}: {
  events: Incident[];
  isLoading: boolean;
  selection: MonitoringSelection;
  /** Reports the device behind the event under the pointer, so the map can mark it. */
  onHoverDevice: (deviceId: string | null) => void;
  onSelectEvent: (eventId: string) => void;
  onSelectDevice: (deviceId: string) => void;
}) {
  // Events from after this moment arrived while someone was watching, so they draw the eye once.
  const [openedAt] = useState(() => Date.now());
  const days = new Map<string, Incident[]>();
  for (const event of events) {
    const day = formatDay(event.lastSeen);
    days.set(day, [...(days.get(day) ?? []), event]);
  }

  return (
    // The day stays in view while its events scroll, and the scrollbar stays above it.
    <ScrollArea className="h-full **:data-[slot=scroll-area-scrollbar]:z-20">
      <div className="flex flex-col pt-4 pb-6">
        <div className="px-4 pb-2">
          <PanelHeading as="h2">Events</PanelHeading>
        </div>
        {events.length === 0 ? (
          <Empty className="border-0 py-10">
            <EmptyHeader>
              <EmptyTitle>{isLoading ? "Loading Events…" : "No Events Yet"}</EmptyTitle>
              {isLoading ? null : (
                <EmptyDescription>Alerts and changes appear here while monitoring is on.</EmptyDescription>
              )}
            </EmptyHeader>
          </Empty>
        ) : (
          [...days].map(([day, dayEvents]) => (
            <section aria-label={day} key={day}>
              <h3 className="sticky top-0 z-10 border-b bg-background px-4 py-1.5 text-xs font-medium">{day}</h3>
              <ul>
                {dayEvents.map((event) => (
                  <li
                    className={cn(
                      "border-b border-border/60",
                      new Date(event.lastSeen).getTime() > openedAt && "event-new",
                    )}
                    key={event.id}
                    onPointerEnter={() => onHoverDevice(event.deviceId ?? null)}
                    onPointerLeave={() => onHoverDevice(null)}
                  >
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
            </section>
          ))
        )}
      </div>
    </ScrollArea>
  );
}

function EventRow({
  event,
  isRelated,
  isSelected,
  onSelect,
  onSelectDevice,
}: {
  event: Incident;
  isRelated: boolean;
  isSelected: boolean;
  onSelect: () => void;
  onSelectDevice: () => void;
}) {
  return (
    <button
      aria-pressed={isSelected}
      className={cn(
        "flex w-full flex-col gap-1 px-4 py-2.5 text-left text-xs leading-relaxed transition-colors duration-150 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
        isRelated && "bg-muted/60",
        isSelected && "bg-accent",
      )}
      onClick={onSelect}
      onDoubleClick={onSelectDevice}
      type="button"
    >
      <span className="flex items-baseline justify-between gap-3">
        <span className="font-medium">{event.deviceName}</span>
        <time
          className="shrink-0 font-mono text-[11px] text-muted-foreground"
          dateTime={new Date(event.lastSeen).toISOString()}
          title={formatExact(event.lastSeen)}
        >
          {formatClock(event.lastSeen)}
        </time>
      </span>
      <span className="text-muted-foreground">{event.message}</span>
      <span className="flex flex-wrap items-center gap-1.5">
        <SeverityLabel severity={event.severity} />
        {event.occurrenceCount > 1 ? <EventCount>{formatCount(event.occurrenceCount, "time")}</EventCount> : null}
        {event.attachments.length > 0 ? (
          <EventCount>{formatCount(event.attachments.length, "attachment")}</EventCount>
        ) : null}
      </span>
    </button>
  );
}

function EventCount({ children }: { children: string }) {
  return <span className="bg-muted px-1 font-mono text-[11px] text-muted-foreground">{children}</span>;
}
