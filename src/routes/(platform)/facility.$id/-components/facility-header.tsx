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
  ScrollTextIcon,
  SettingsIcon,
  SquareIcon,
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

export interface FacilityHeaderProps {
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

/** Says which facility this is and how it is monitored, and holds every action on it. */
export function FacilityHeader(props: FacilityHeaderProps) {
  const { editMode, isMobile, monitoringStatus, name } = props;
  const isEditing = editMode === "edit";

  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b px-2 sm:gap-3 sm:px-3">
      <Button asChild size="icon" variant="ghost">
        <Link aria-label="Back to facilities" to="/dashboard">
          <ArrowLeftIcon />
        </Link>
      </Button>
      <div className="flex min-w-0 flex-1 flex-col items-start gap-1 md:flex-row md:items-center md:gap-2.5">
        <h1 className="max-w-full truncate font-heading text-sm leading-none font-semibold md:text-base">{name}</h1>
        {isEditing ? <SaveState {...props} /> : <StatusBadge style={MONITORING_STATUS[monitoringStatus]} />}
      </div>
      {isMobile ? (
        <>
          {isEditing ? (
            <Button onClick={props.onToggleEdit}>
              <CheckIcon data-icon="inline-start" />
              Done
            </Button>
          ) : (
            <MonitoringButton {...props} />
          )}
          <MoreMenu {...props} />
        </>
      ) : isEditing ? (
        <EditActions {...props} />
      ) : (
        <MonitoringActions {...props} />
      )}
    </header>
  );
}

function SaveState({ isDirty, isSaving }: FacilityHeaderProps) {
  return (
    <span className="text-xs leading-none text-muted-foreground" role="status">
      Editing, {isSaving ? "saving…" : isDirty ? "not saved yet" : "all changes saved"}
    </span>
  );
}

function MonitoringButton({ isMonitoringBusy, monitoringStatus, onToggleMonitoring }: FacilityHeaderProps) {
  const isRunning = monitoringStatus === "running";
  return (
    <Button
      disabled={isMonitoringBusy}
      onClick={onToggleMonitoring}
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
        <span className="max-lg:sr-only"> Monitoring</span>
      </span>
    </Button>
  );
}

function MonitoringActions(props: FacilityHeaderProps) {
  const { chat, facilityId, onChangeView, onOpenLogs, onOpenSettings, onToggleEdit, view } = props;
  return (
    <div className="flex items-center gap-1.5">
      <ToggleGroup
        aria-label="Map view"
        onValueChange={(value) => value && onChangeView(value as "2d" | "3d")}
        spacing={0}
        type="single"
        value={view}
        variant="outline"
      >
        <ToggleGroupItem value="2d">2D</ToggleGroupItem>
        <ToggleGroupItem value="3d">3D</ToggleGroupItem>
      </ToggleGroup>
      <MonitoringButton {...props} />
      <LabeledButton icon={PencilIcon} label="Edit Layout" onClick={onToggleEdit} />
      <Tooltip>
        <TooltipTrigger asChild>
          <Button asChild variant="outline">
            <Link params={{ id: facilityId }} to="/manage/$id">
              <BarChart3Icon data-icon="inline-start" />
              <span className="max-lg:sr-only">Manage</span>
            </Link>
          </Button>
        </TooltipTrigger>
        <TooltipContent>Manage</TooltipContent>
      </Tooltip>
      {chat}
      <IconButton icon={ScrollTextIcon} label="Logs and Workflows" onClick={onOpenLogs} />
      <Menubar className="h-auto border-0 p-0 pointer-coarse:h-auto">
        <MenubarMenu>
          <MenubarTrigger aria-label="File" className="h-8 px-2.5">
            File
          </MenubarTrigger>
          <MenubarContent align="end">
            <FileItems {...props} />
          </MenubarContent>
        </MenubarMenu>
      </Menubar>
      <IconButton icon={SettingsIcon} label="Settings" onClick={onOpenSettings} />
    </div>
  );
}

function EditActions(props: FacilityHeaderProps) {
  const { canRedo, canUndo, isSaving, onOpenSettings, onRedo, onSave, onToggleEdit, onUndo } = props;
  return (
    <div className="flex items-center gap-1.5">
      <Menubar className="h-auto border-0 p-0 pointer-coarse:h-auto">
        <MenubarMenu>
          <MenubarTrigger className="h-8 px-2.5">File</MenubarTrigger>
          <MenubarContent>
            <FileItems {...props} />
          </MenubarContent>
        </MenubarMenu>
        <MenubarMenu>
          <MenubarTrigger className="h-8 px-2.5">Edit</MenubarTrigger>
          <MenubarContent className="min-w-52">
            <EditItems {...props} />
          </MenubarContent>
        </MenubarMenu>
      </Menubar>
      <IconButton disabled={!canUndo} icon={Undo2Icon} label="Undo" onClick={onUndo} />
      <IconButton disabled={!canRedo} icon={Redo2Icon} label="Redo" onClick={onRedo} />
      <IconButton icon={SettingsIcon} label="Settings" onClick={onOpenSettings} />
      <Button disabled={isSaving} onClick={onSave} variant="outline">
        <SaveIcon data-icon="inline-start" />
        Save
      </Button>
      <Button onClick={onToggleEdit}>
        <CheckIcon data-icon="inline-start" />
        Done
      </Button>
    </div>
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
                <ScrollTextIcon />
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

interface ActionButtonProps {
  disabled?: boolean;
  icon: LucideIcon;
  label: string;
  onClick: () => void;
}

function IconButton({ disabled, icon: Icon, label, onClick }: ActionButtonProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button aria-label={label} disabled={disabled} onClick={onClick} size="icon" variant="ghost">
          <Icon />
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

/** Shows its label where there is room, and always has it as a name and a tooltip. */
function LabeledButton({ disabled, icon: Icon, label, onClick }: ActionButtonProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button disabled={disabled} onClick={onClick} variant="outline">
          <Icon data-icon="inline-start" />
          <span className="max-lg:sr-only">{label}</span>
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
