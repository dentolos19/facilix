import { SeverityLabel } from "#/components/status-indicator";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "#/components/ui/empty";
import { ScrollArea } from "#/components/ui/scroll-area";
import { formatCount, formatExact } from "#/lib/format";
import type { Incident } from "#/lib/monitoring/incidents";
import { isDeviceSelected, isEventSelected, type MonitoringSelection } from "#/lib/monitoring/selection";
import { cn } from "#/lib/utils";

import { PanelHeading } from "./details-panel";

/** What happened in the facility, newest first. Selecting an event shows its evidence. */
export function EventsPanel({
  events,
  isLoading,
  selection,
  onSelectEvent,
  onSelectDevice,
}: {
  events: Incident[];
  isLoading: boolean;
  selection: MonitoringSelection;
  onSelectEvent: (eventId: string) => void;
  onSelectDevice: (deviceId: string) => void;
}) {
  return (
    <ScrollArea className="h-full">
      <div className="flex flex-col gap-2 p-4">
        <PanelHeading as="h2">Global Events</PanelHeading>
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
          <ul className="flex flex-col gap-1">
            {events.map((event) => (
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
        "flex w-full flex-col gap-0.5 border-l-2 border-transparent px-2 py-1.5 text-left text-xs leading-relaxed outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring",
        isRelated && "border-muted-foreground/50 bg-muted",
        isSelected && "border-foreground bg-accent",
      )}
      onClick={onSelect}
      onDoubleClick={onSelectDevice}
      type="button"
    >
      <span className="flex flex-wrap items-center gap-1.5">
        <span className="font-medium">{event.deviceName}</span>
        <SeverityLabel severity={event.severity} />
        {event.occurrenceCount > 1 ? <EventCount>{formatCount(event.occurrenceCount, "time")}</EventCount> : null}
        {event.attachments.length > 0 ? (
          <EventCount>{formatCount(event.attachments.length, "attachment")}</EventCount>
        ) : null}
      </span>
      <span className="text-muted-foreground">{event.message}</span>
      <time className="text-[11px] text-muted-foreground" dateTime={new Date(event.lastSeen).toISOString()}>
        {event.occurrenceCount > 1 ? "Last seen " : null}
        {formatExact(event.lastSeen)}
      </time>
    </button>
  );
}

function EventCount({ children }: { children: string }) {
  return <span className="bg-muted px-1 font-mono text-[11px] text-muted-foreground">{children}</span>;
}
