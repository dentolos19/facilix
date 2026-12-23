import { SearchIcon, Trash2Icon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { ConfirmDialog } from "#/components/confirm-dialog";
import { EventRows } from "#/components/event-log";
import { ProcessList } from "#/components/process-list";
import { Button } from "#/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "#/components/ui/dialog";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "#/components/ui/empty";
import { InputGroup, InputGroupAddon, InputGroupInput } from "#/components/ui/input-group";
import { PlatformTabs } from "#/components/ui/platform-tabs";
import { ScrollArea } from "#/components/ui/scroll-area";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "#/components/ui/select";
import type { FacilityEventRow } from "#/lib/functions/events";
import { type FacilityProcessRow, getFacilityProcesses } from "#/lib/functions/facility-processes";
import { logTypeLabel } from "#/lib/monitoring/logs";

const DIALOG_TABS = [
  { id: "logs", label: "Logs" },
  { id: "workflows", label: "Workflows" },
] as const;

const PROCESS_REFRESH_INTERVAL_MS = 5_000;

type Severity = FacilityEventRow["severity"] | "all";

interface FacilityLogsDialogProps {
  /** Every event of the facility, whichever types the settings show. */
  events: FacilityEventRow[];
  facilityId: string;
  /** The names of the devices by ID, to label and search events. */
  deviceNames: ReadonlyMap<string, string>;
  onClearLogs: () => Promise<void>;
  onOpenChange: (open: boolean) => void;
  open: boolean;
}

/** Every recorded event, and how each CCTV recording was analyzed. */
export function FacilityLogsDialog({
  deviceNames,
  events,
  facilityId,
  onClearLogs,
  onOpenChange,
  open,
}: FacilityLogsDialogProps) {
  const [activeTab, setActiveTab] = useState<(typeof DIALOG_TABS)[number]["id"]>("logs");

  return (
    <Dialog
      onOpenChange={(isOpen) => {
        if (!isOpen) setActiveTab("logs");
        onOpenChange(isOpen);
      }}
      open={open}
    >
      <DialogContent className="flex h-[min(42rem,calc(100dvh-3rem-var(--concept-notice-height)))] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
        <DialogHeader className="px-4 pt-4 pb-2">
          <DialogTitle>Logs and Workflows</DialogTitle>
          <DialogDescription>Everything that was recorded, and how each CCTV recording was analyzed.</DialogDescription>
        </DialogHeader>
        <PlatformTabs activeTab={activeTab} onChange={setActiveTab} tabs={DIALOG_TABS} />
        {activeTab === "logs" ? (
          <Logs deviceNames={deviceNames} events={events} onClearLogs={onClearLogs} />
        ) : (
          <Workflows facilityId={facilityId} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function Logs({
  deviceNames,
  events,
  onClearLogs,
}: Pick<FacilityLogsDialogProps, "deviceNames" | "events" | "onClearLogs">) {
  const [isConfirming, setIsConfirming] = useState(false);
  const [query, setQuery] = useState("");
  const [severity, setSeverity] = useState<Severity>("all");

  const named = useMemo(
    () =>
      events.map((event) => ({
        ...event,
        deviceName: event.deviceId ? (deviceNames.get(event.deviceId) ?? "Removed Device") : undefined,
      })),
    [deviceNames, events],
  );
  const search = query.trim().toLowerCase();
  const visible = named.filter(
    (event) =>
      (severity === "all" || event.severity === severity) &&
      [event.message, event.type, logTypeLabel(event.type), event.deviceName, event.deviceId].some((text) =>
        text?.toLowerCase().includes(search),
      ),
  );
  const count = (value: Severity) =>
    (value === "all" ? events : events.filter((event) => event.severity === value)).length.toLocaleString();

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
        <InputGroup className="min-w-44 flex-1">
          <InputGroupAddon>
            <SearchIcon />
          </InputGroupAddon>
          <InputGroupInput
            aria-label="Search logs"
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search logs"
            type="search"
            value={query}
          />
        </InputGroup>
        <Select onValueChange={(value) => setSeverity(value as Severity)} value={severity}>
          <SelectTrigger aria-label="Filter by severity" className="w-36">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectItem value="all">All ({count("all")})</SelectItem>
              <SelectItem value="error">Critical ({count("error")})</SelectItem>
              <SelectItem value="warn">Warning ({count("warn")})</SelectItem>
              <SelectItem value="info">Info ({count("info")})</SelectItem>
            </SelectGroup>
          </SelectContent>
        </Select>
        <Button disabled={events.length === 0} onClick={() => setIsConfirming(true)} variant="outline">
          <Trash2Icon data-icon="inline-start" />
          Clear All
        </Button>
      </div>

      <ScrollArea className="min-h-0 flex-1">
        {visible.length > 0 ? (
          <EventRows events={visible} />
        ) : (
          <Notice
            description={
              events.length > 0
                ? "Try another word or severity."
                : "Alerts and changes are recorded here while monitoring is on."
            }
            title={events.length > 0 ? "No Matching Logs" : "No Logs Yet"}
          />
        )}
      </ScrollArea>

      <ConfirmDialog
        confirmLabel="Clear All"
        description="This deletes every event of this facility for all members, including alerts. It cannot be undone."
        onConfirm={onClearLogs}
        onOpenChange={setIsConfirming}
        open={isConfirming}
        pendingLabel="Clearing…"
        title="Clear All Events?"
      />
    </>
  );
}

function Workflows({ facilityId }: { facilityId: string }) {
  const [processes, setProcesses] = useState<FacilityProcessRow[] | null>(null);
  const [hasFailed, setHasFailed] = useState(false);

  useEffect(() => {
    let isCanceled = false;
    const load = async () => {
      try {
        const rows = await getFacilityProcesses({ data: { facilityId } });
        if (isCanceled) return;
        setProcesses(rows as FacilityProcessRow[]);
        setHasFailed(false);
      } catch {
        if (!isCanceled) setHasFailed(true);
      }
    };
    void load();
    const interval = window.setInterval(() => void load(), PROCESS_REFRESH_INTERVAL_MS);
    return () => {
      isCanceled = true;
      window.clearInterval(interval);
    };
  }, [facilityId]);

  return (
    <ScrollArea className="min-h-0 flex-1">
      {hasFailed ? (
        <p className="border-b bg-destructive/10 px-4 py-2.5 text-destructive" role="alert">
          Unable to load the workflows. Facilix will try again in a few seconds.
        </p>
      ) : null}
      {processes?.length ? (
        <ProcessList processes={processes} />
      ) : hasFailed ? null : (
        <Notice
          description={processes ? "A workflow starts each time a camera saves a recording." : "This takes a moment."}
          title={processes ? "No Workflows Yet" : "Loading Workflows…"}
        />
      )}
    </ScrollArea>
  );
}

function Notice({ description, title }: { description: string; title: string }) {
  return (
    <Empty className="border-0 py-12">
      <EmptyHeader>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}
