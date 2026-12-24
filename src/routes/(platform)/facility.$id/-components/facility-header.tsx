import { formatForDisplay } from "@tanstack/react-hotkeys";
import { Link } from "@tanstack/react-router";
import {
  ArrowDownIcon,
  ArrowDownToLineIcon,
  ArrowLeftIcon,
  ArrowUpIcon,
  ArrowUpToLineIcon,
  BarChart3Icon,
  BoxIcon,
  CheckIcon,
  CopyIcon,
  DownloadIcon,
  EllipsisVerticalIcon,
  ImagePlusIcon,
  type LucideIcon,
  MapIcon,
  MessageCircleIcon,
  PencilIcon,
  PlayIcon,
  Redo2Icon,
  SaveIcon,
  SettingsIcon,
  SquareIcon,
  TerminalIcon,
  Trash2Icon,
  Undo2Icon,
} from "lucide-react";
import type { ReactNode } from "react";

import { MONITORING_STATUS, StatusBadge } from "#/components/status-indicator";
import { Button } from "#/components/ui/button";
import {
  Menubar,
  MenubarContent,
  MenubarItem,
  MenubarMenu,
  MenubarSeparator,
  MenubarShortcut,
  MenubarTrigger,
} from "#/components/ui/menubar";
import { Spinner } from "#/components/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "#/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip";
import type { MonitoringStatus } from "#/lib/monitoring/types";
import type { LayerMove } from "#/lib/placed-items";

import type { EditMode } from "../-helpers/types";

interface FacilityHeaderProps {
  canDelete: boolean;
  canRedo: boolean;
  canReorder: boolean;
  canUndo: boolean;
  /** The chat button with its popover, which only fits on larger screens. */
  chat: ReactNode;
  editMode: EditMode;
  facilityId: string;
  isDirty: boolean;
  isDuplicating: boolean;
  isImporting: boolean;
  isMobile: boolean;
  isMonitoringBusy: boolean;
  isSaving: boolean;
  monitoringStatus: MonitoringStatus;
  name: string;
  onChangeView: (view: "2d" | "3d") => void;
  onDelete: () => void;
  onDuplicate: () => void;
  onExport: () => void;
  onImport: () => void;
  onOpenChat: () => void;
  onOpenLogs: () => void;
  onOpenSettings: () => void;
  onRedo: () => void;
  onReorder: (move: LayerMove) => void;
  onSave: () => void;
  onToggleEdit: () => void;
  onToggleMonitoring: () => void;
  onUndo: () => void;
  view: "2d" | "3d";
}

/** Says which facility this is, and holds every action on it. */
export function FacilityHeader(props: FacilityHeaderProps) {
  return props.isMobile ? <PhoneHeader {...props} /> : <MenuBar {...props} />;
}

/** One slim bar of menus and icons, which leaves the screen to the map. */
function MenuBar(props: FacilityHeaderProps) {
  const { editMode, isDirty, isSaving, monitoringStatus, name } = props;
  const isEditing = editMode === "edit";
  return (
    <header className="flex h-10 shrink-0 items-center gap-2 border-b px-1.5 pointer-coarse:h-12">
      <Tooltip>
        <TooltipTrigger asChild>
          <Button asChild size="icon-sm" variant="ghost">
            <Link aria-label="Back to Facilities" to="/dashboard">
              <ArrowLeftIcon />
            </Link>
          </Button>
        </TooltipTrigger>
        <TooltipContent>Back to Facilities</TooltipContent>
      </Tooltip>
      <h1 className="min-w-0 truncate text-sm font-medium">{name}</h1>
      <Divider />
      <Menubar className="h-auto border-0 p-0 pointer-coarse:h-auto">
        <MenubarMenu>
          <MenubarTrigger>File</MenubarTrigger>
          <MenubarContent>
            <FileItems {...props} />
          </MenubarContent>
        </MenubarMenu>
        {isEditing ? (
          <MenubarMenu>
            <MenubarTrigger>Edit</MenubarTrigger>
            <MenubarContent className="min-w-52">
              <EditItems {...props} />
            </MenubarContent>
          </MenubarMenu>
        ) : null}
      </Menubar>
      {isEditing ? (
        <span className="truncate text-xs text-muted-foreground" role="status">
          {saveState(isDirty, isSaving)}
        </span>
      ) : monitoringStatus === "stopped" ? null : (
        <StatusBadge style={MONITORING_STATUS[monitoringStatus]} />
      )}
      <div className="ml-auto flex shrink-0 items-center gap-0.5">
        {isEditing ? <EditActions {...props} /> : <MonitoringActions {...props} />}
      </div>
    </header>
  );
}

function PhoneHeader(props: FacilityHeaderProps) {
  const { editMode, isDirty, isSaving, monitoringStatus, name, onToggleEdit } = props;
  const isEditing = editMode === "edit";
  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b px-2">
      <Button asChild size="icon" variant="ghost">
        <Link aria-label="Back to facilities" to="/dashboard">
          <ArrowLeftIcon />
        </Link>
      </Button>
      <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
        <h1 className="max-w-full truncate font-heading text-sm leading-none font-semibold">{name}</h1>
        {isEditing ? (
          <span className="text-xs leading-none text-muted-foreground" role="status">
            Editing, {saveState(isDirty, isSaving).toLowerCase()}
          </span>
        ) : (
          <StatusBadge style={MONITORING_STATUS[monitoringStatus]} />
        )}
      </div>
      {isEditing ? (
        <Button onClick={onToggleEdit}>
          <CheckIcon data-icon="inline-start" />
          Done
        </Button>
      ) : (
        <MonitoringButton {...props} />
      )}
      <MoreMenu {...props} />
    </header>
  );
}

function saveState(isDirty: boolean, isSaving: boolean): string {
  return isSaving ? "Saving…" : isDirty ? "Not saved yet" : "All changes saved";
}

function MonitoringButton({ isMobile, isMonitoringBusy, monitoringStatus, onToggleMonitoring }: FacilityHeaderProps) {
  const isRunning = monitoringStatus === "running";
  return (
    <Button
      disabled={isMonitoringBusy}
      onClick={onToggleMonitoring}
      size={isMobile ? "default" : "sm"}
      variant={isRunning || isMonitoringBusy ? "outline" : "default"}
    >
      {isMonitoringBusy ? (
        <Spinner aria-hidden data-icon="inline-start" />
      ) : isRunning ? (
        <SquareIcon data-icon="inline-start" />
      ) : (
        <PlayIcon data-icon="inline-start" />
      )}
      <span>
        {monitoringStatus === "stopping" || isRunning ? "Stop" : "Start"}
        <span className={isMobile ? "sr-only" : undefined}> Monitoring</span>
      </span>
    </Button>
  );
}

function MonitoringActions(props: FacilityHeaderProps) {
  const { chat, facilityId, onChangeView, view } = props;
  return (
    <>
      <ToggleGroup
        aria-label="Map View"
        onValueChange={(next) => next && onChangeView(next === "3d" ? "3d" : "2d")}
        size="sm"
        spacing={0}
        type="single"
        value={view}
        variant="outline"
      >
        <ToggleGroupItem className="h-7 px-2.5 text-xs" value="2d">
          2D
        </ToggleGroupItem>
        <ToggleGroupItem className="h-7 px-2.5 text-xs" value="3d">
          3D
        </ToggleGroupItem>
      </ToggleGroup>
      <Divider />
      <Tooltip>
        <TooltipTrigger asChild>
          <Button asChild size="icon-sm" variant="ghost">
            <Link aria-label="Manage" params={{ id: facilityId }} to="/manage/$id">
              <BarChart3Icon />
            </Link>
          </Button>
        </TooltipTrigger>
        <TooltipContent>Manage</TooltipContent>
      </Tooltip>
      <IconButton icon={TerminalIcon} label="Logs and Workflows" onClick={props.onOpenLogs} />
      {chat}
      <IconButton icon={SettingsIcon} label="Settings" onClick={props.onOpenSettings} />
      <Divider />
      <IconButton icon={PencilIcon} label="Edit Layout" onClick={props.onToggleEdit} />
      <MonitoringButton {...props} />
    </>
  );
}

function EditActions(props: FacilityHeaderProps) {
  const { canRedo, canUndo, isDirty, isSaving, onOpenSettings, onRedo, onSave, onToggleEdit, onUndo } = props;
  return (
    <>
      <IconButton disabled={!canUndo} icon={Undo2Icon} label="Undo" onClick={onUndo} />
      <IconButton disabled={!canRedo} icon={Redo2Icon} label="Redo" onClick={onRedo} />
      <Divider />
      <span className="relative">
        <IconButton disabled={isSaving} icon={SaveIcon} isBusy={isSaving} label="Save" onClick={onSave} />
        {isDirty && !isSaving ? (
          <span className="pointer-events-none absolute top-0.5 right-0.5 size-2 rounded-full bg-warning" />
        ) : null}
      </span>
      <IconButton icon={SettingsIcon} label="Settings" onClick={onOpenSettings} />
      <Divider />
      <Button onClick={onToggleEdit} size="sm">
        <CheckIcon data-icon="inline-start" />
        Done
      </Button>
    </>
  );
}

/** Everything the phone header has no room for. */
function MoreMenu(props: FacilityHeaderProps) {
  const { editMode, facilityId, onChangeView, onOpenChat, onOpenLogs, onOpenSettings, onToggleEdit, view } = props;
  return (
    <Menubar className="h-auto border-0 p-0 pointer-coarse:h-auto">
      <MenubarMenu>
        <MenubarTrigger aria-label="More actions" className="min-h-8 min-w-8 justify-center pointer-coarse:min-w-11">
          <EllipsisVerticalIcon className="size-5" />
        </MenubarTrigger>
        <MenubarContent
          align="end"
          className="max-h-(--radix-menubar-content-available-height) min-w-60 overflow-y-auto"
          collisionPadding={8}
        >
          {editMode === "edit" ? (
            <EditItems {...props} />
          ) : (
            <>
              <MenubarItem onSelect={() => onChangeView(view === "3d" ? "2d" : "3d")}>
                {view === "3d" ? <MapIcon /> : <BoxIcon />}
                {view === "3d" ? "Show in 2D" : "Show in 3D"}
              </MenubarItem>
              <MenubarItem onSelect={onToggleEdit}>
                <PencilIcon />
                Edit Layout
              </MenubarItem>
              <MenubarItem asChild>
                <Link params={{ id: facilityId }} to="/manage/$id">
                  <BarChart3Icon />
                  Manage
                </Link>
              </MenubarItem>
              <MenubarItem onSelect={onOpenChat}>
                <MessageCircleIcon />
                Chat
              </MenubarItem>
              <MenubarItem onSelect={onOpenLogs}>
                <TerminalIcon />
                Logs and Workflows
              </MenubarItem>
            </>
          )}
          <MenubarSeparator />
          <FileItems {...props} />
          <MenubarSeparator />
          <MenubarItem onSelect={onOpenSettings}>
            <SettingsIcon />
            Settings
          </MenubarItem>
        </MenubarContent>
      </MenubarMenu>
    </Menubar>
  );
}

function FileItems({
  editMode,
  isDuplicating,
  isImporting,
  isMobile,
  isSaving,
  onDuplicate,
  onExport,
  onImport,
  onSave,
}: FacilityHeaderProps) {
  return (
    <>
      {editMode === "edit" ? (
        <>
          <MenubarItem disabled={isSaving} onSelect={onSave}>
            <SaveIcon />
            Save
            {isMobile ? null : <MenubarShortcut>{formatForDisplay("Mod+S")}</MenubarShortcut>}
          </MenubarItem>
          <MenubarItem disabled={isImporting} onSelect={onImport}>
            <ImagePlusIcon />
            {isImporting ? "Importing…" : "Import…"}
          </MenubarItem>
        </>
      ) : null}
      <MenubarItem disabled={isDuplicating} onSelect={onDuplicate}>
        <CopyIcon />
        {isDuplicating ? "Duplicating…" : "Duplicate Facility"}
      </MenubarItem>
      <MenubarItem onSelect={onExport}>
        <DownloadIcon />
        Export Layout
      </MenubarItem>
    </>
  );
}

const LAYER_MOVES: { icon: LucideIcon; label: string; move: LayerMove }[] = [
  { icon: ArrowUpToLineIcon, label: "Bring to Front", move: "front" },
  { icon: ArrowUpIcon, label: "Move Up", move: "up" },
  { icon: ArrowDownIcon, label: "Move Down", move: "down" },
  { icon: ArrowDownToLineIcon, label: "Send to Back", move: "back" },
];

function EditItems({
  canDelete,
  canRedo,
  canReorder,
  canUndo,
  isMobile,
  onDelete,
  onRedo,
  onReorder,
  onUndo,
}: FacilityHeaderProps) {
  return (
    <>
      <MenubarItem disabled={!canUndo} onSelect={onUndo}>
        <Undo2Icon />
        Undo
        {isMobile ? null : <MenubarShortcut>{formatForDisplay("Mod+Z")}</MenubarShortcut>}
      </MenubarItem>
      <MenubarItem disabled={!canRedo} onSelect={onRedo}>
        <Redo2Icon />
        Redo
        {isMobile ? null : <MenubarShortcut>{formatForDisplay("Mod+Shift+Z")}</MenubarShortcut>}
      </MenubarItem>
      <MenubarSeparator />
      {LAYER_MOVES.map(({ icon: Icon, label, move }) => (
        <MenubarItem disabled={!canReorder} key={move} onSelect={() => onReorder(move)}>
          <Icon />
          {label}
        </MenubarItem>
      ))}
      <MenubarSeparator />
      <MenubarItem disabled={!canDelete} onSelect={onDelete} variant="destructive">
        <Trash2Icon />
        Delete
        {isMobile ? null : <MenubarShortcut>{formatForDisplay("Backspace")}</MenubarShortcut>}
      </MenubarItem>
    </>
  );
}

/** A thin line between groups of buttons in the bar. */
function Divider() {
  return <span aria-hidden className="mx-1.5 h-4 w-px shrink-0 bg-border" />;
}

function IconButton({
  disabled,
  icon: Icon,
  isBusy,
  label,
  onClick,
}: {
  disabled?: boolean;
  icon: LucideIcon;
  isBusy?: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button aria-label={label} disabled={disabled} onClick={onClick} size="icon-sm" variant="ghost">
          {isBusy ? <Spinner aria-hidden /> : <Icon />}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
