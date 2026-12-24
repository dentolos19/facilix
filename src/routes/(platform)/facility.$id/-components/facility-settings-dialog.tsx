import { Trash2Icon, UserPlusIcon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "#/components/confirm-dialog";
import { Button } from "#/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "#/components/ui/dialog";
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel } from "#/components/ui/field";
import { Input } from "#/components/ui/input";
import { PlatformTabs } from "#/components/ui/platform-tabs";
import { Spinner } from "#/components/ui/spinner";
import { Switch } from "#/components/ui/switch";
import {
  addFacilityMember,
  type FacilityMemberRow,
  getFacilityMembers,
  removeFacilityMember,
} from "#/lib/functions/facility-members";
import { MAX_FACILITY_NAME_LENGTH } from "#/lib/layouts";
import { type FacilitySettings, LOG_CATEGORY_LABELS, logTypesByCategory } from "#/lib/monitoring/event-types";

const TABS = [
  { id: "general", label: "General" },
  { id: "events", label: "Events" },
  { id: "members", label: "Members" },
] as const;

interface FacilitySettingsDialogProps {
  facilityId: string;
  isMonitoring: boolean;
  name: string;
  onDelete: () => Promise<void>;
  onOpenChange: (open: boolean) => void;
  /** Saves both and says whether it worked. */
  onSave: (name: string, settings: FacilitySettings) => Promise<boolean>;
  open: boolean;
  settings: FacilitySettings;
}

export function FacilitySettingsDialog({ onOpenChange, open, ...props }: FacilitySettingsDialogProps) {
  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="flex max-h-[calc(100dvh-3rem-var(--concept-notice-height))] flex-col gap-0 overflow-hidden p-0 sm:max-w-xl">
        {/* Unmounted when closed, so changes that were not saved are gone the next time it opens. */}
        <SettingsForm {...props} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function SettingsForm({
  facilityId,
  isMonitoring,
  name: savedName,
  onClose,
  onDelete,
  onSave,
  settings,
}: Omit<FacilitySettingsDialogProps, "onOpenChange" | "open"> & { onClose: () => void }) {
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("general");
  const [name, setName] = useState(savedName);
  const [enabledLogTypes, setEnabledLogTypes] = useState(settings.globalEvents.enabledLogTypes);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const isNameMissing = !name.trim();

  const save = async () => {
    setIsSaving(true);
    const isSaved = await onSave(name.trim(), { globalEvents: { enabledLogTypes } });
    setIsSaving(false);
    if (isSaved) onClose();
  };

  return (
    <>
      <DialogHeader className="px-4 pt-4 pb-2">
        <DialogTitle>Facility Settings</DialogTitle>
        <DialogDescription>These apply to every member of this facility.</DialogDescription>
      </DialogHeader>
      <PlatformTabs activeTab={tab} onChange={setTab} tabs={TABS} />

      <div className="min-h-64 flex-1 overflow-y-auto p-4">
        {tab === "general" ? (
          <form
            className="flex flex-col gap-6"
            id="facility-settings"
            onSubmit={(event) => {
              event.preventDefault();
              if (!isNameMissing) void save();
            }}
          >
            <Field data-invalid={isNameMissing || undefined}>
              <FieldLabel htmlFor="facility-name">Facility Name</FieldLabel>
              <Input
                aria-invalid={isNameMissing}
                id="facility-name"
                maxLength={MAX_FACILITY_NAME_LENGTH}
                onChange={(event) => setName(event.target.value)}
                value={name}
              />
              {isNameMissing ? <FieldDescription>Enter a name.</FieldDescription> : null}
            </Field>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
              <div className="min-w-48 flex-1">
                <h3 className="font-heading font-medium">Delete Facility</h3>
                <p className="text-muted-foreground" id="delete-facility-help">
                  {isMonitoring
                    ? "Stop monitoring before you delete this facility."
                    : "Removes its layout, devices, events, and recordings for every member."}
                </p>
              </div>
              <Button
                aria-describedby="delete-facility-help"
                disabled={isMonitoring}
                onClick={() => setIsDeleting(true)}
                type="button"
                variant="destructive"
              >
                Delete Facility
              </Button>
            </div>
          </form>
        ) : null}
        {tab === "events" ? <EventSettings enabled={enabledLogTypes} onChange={setEnabledLogTypes} /> : null}
        {tab === "members" ? <Members facilityId={facilityId} /> : null}
      </div>

      <DialogFooter className="flex-row justify-end border-t p-4">
        {tab === "members" ? (
          <Button onClick={onClose} variant="outline">
            Done
          </Button>
        ) : (
          <>
            <Button onClick={onClose} variant="outline">
              Cancel
            </Button>
            <Button disabled={isNameMissing || isSaving} onClick={() => void save()}>
              {isSaving ? "Saving…" : "Save Changes"}
            </Button>
          </>
        )}
      </DialogFooter>

      <ConfirmDialog
        confirmLabel="Delete Facility"
        description={`This deletes "${savedName}" with its layout, devices, events, and recordings for every member. It cannot be undone.`}
        onConfirm={onDelete}
        onOpenChange={setIsDeleting}
        open={isDeleting}
        pendingLabel="Deleting…"
        title="Delete This Facility?"
      />
    </>
  );
}

function EventSettings({ enabled, onChange }: { enabled: string[]; onChange: (types: string[]) => void }) {
  return (
    <div className="flex flex-col gap-5">
      <p className="text-muted-foreground">
        Choose what to keep and show as events. Warnings and failures are always kept.
      </p>
      {Object.entries(logTypesByCategory()).map(([category, types]) => (
        <section className="flex flex-col gap-1" key={category}>
          <h3 className="font-heading font-medium">
            {LOG_CATEGORY_LABELS[category as keyof typeof LOG_CATEGORY_LABELS]}
          </h3>
          <FieldGroup className="gap-0 divide-y">
            {types.map(({ description, highVolume, important, label, type }) => (
              <Field className="min-h-11 py-2" key={type} orientation="horizontal">
                <FieldContent>
                  <FieldLabel htmlFor={`log-${type}`}>{label}</FieldLabel>
                  <FieldDescription>
                    {description}
                    {important ? " Always on." : highVolume ? " This happens often." : null}
                  </FieldDescription>
                </FieldContent>
                <Switch
                  checked={important || enabled.includes(type)}
                  disabled={important}
                  id={`log-${type}`}
                  onCheckedChange={(isOn) =>
                    onChange(isOn ? [...enabled, type] : enabled.filter((enabledType) => enabledType !== type))
                  }
                />
              </Field>
            ))}
          </FieldGroup>
        </section>
      ))}
    </div>
  );
}

function Members({ facilityId }: { facilityId: string }) {
  const [members, setMembers] = useState<FacilityMemberRow[] | null>(null);
  const [hasFailed, setHasFailed] = useState(false);
  const [email, setEmail] = useState("");
  const [isAdding, setIsAdding] = useState(false);
  const [removing, setRemoving] = useState<FacilityMemberRow | null>(null);

  const load = useCallback(async () => {
    setHasFailed(false);
    try {
      setMembers(await getFacilityMembers({ data: { facilityId } }));
    } catch {
      setHasFailed(true);
    }
  }, [facilityId]);

  useEffect(() => {
    void load();
  }, [load]);

  const add = async () => {
    setIsAdding(true);
    try {
      await addFacilityMember({ data: { email: email.trim(), facilityId } });
      setEmail("");
      toast.success("Member added.");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to add the member.");
    } finally {
      setIsAdding(false);
    }
  };

  const remove = async (member: FacilityMemberRow) => {
    try {
      await removeFacilityMember({ data: { facilityId, userId: member.userId } });
      toast.success("Member removed.");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to remove the member. Please try again.");
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void add();
        }}
      >
        <Field>
          <FieldLabel htmlFor="member-email">Add a Member</FieldLabel>
          <div className="flex gap-2">
            <Input
              autoComplete="off"
              disabled={isAdding}
              id="member-email"
              onChange={(event) => setEmail(event.target.value)}
              placeholder="name@example.com"
              required
              type="email"
              value={email}
            />
            <Button disabled={!email.trim() || isAdding} type="submit">
              {isAdding ? <Spinner data-icon="inline-start" /> : <UserPlusIcon data-icon="inline-start" />}
              Add
            </Button>
          </div>
          <FieldDescription>They need a Facilix account with this email address.</FieldDescription>
        </Field>
      </form>

      {hasFailed ? (
        <div className="flex items-center justify-between gap-3 border border-destructive/30 bg-destructive/10 px-3 py-2">
          <p className="text-destructive" role="alert">
            Unable to load the members.
          </p>
          <Button onClick={() => void load()} size="sm" variant="outline">
            Try Again
          </Button>
        </div>
      ) : members === null ? (
        <div className="flex justify-center py-6">
          <Spinner aria-label="Loading the members" />
        </div>
      ) : (
        <ul className="divide-y border-y">
          {members.map((member) => (
            <li className="flex min-h-12 items-center gap-3 py-2" key={member.userId}>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{member.userName}</p>
                <p className="truncate text-muted-foreground">{member.userEmail}</p>
              </div>
              {member.role === "admin" ? <span className="shrink-0 text-muted-foreground">Admin</span> : null}
              <Button
                aria-label={`Remove ${member.userName}`}
                onClick={() => setRemoving(member)}
                size="icon-sm"
                variant="ghost"
              >
                <Trash2Icon />
              </Button>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        confirmLabel="Remove"
        description={`${removing?.userName ?? "This person"} will no longer see this facility. You can add them again later.`}
        onConfirm={async () => {
          if (removing) await remove(removing);
        }}
        onOpenChange={(isOpen) => !isOpen && setRemoving(null)}
        open={removing !== null}
        pendingLabel="Removing…"
        title="Remove This Member?"
      />
    </div>
  );
}
