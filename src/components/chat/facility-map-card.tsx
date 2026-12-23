import { Link } from "@tanstack/react-router";
import { ExpandIcon, MapIcon } from "lucide-react";
import { useState } from "react";

import { ChatCard, ChatCardEmpty } from "#/components/chat/chat-card";
import { deviceStatusStyle, TONE_COLOR } from "#/components/status-indicator";
import { Button } from "#/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "#/components/ui/dialog";
import type { UiFacilityMap, UiFacilityMapItem } from "#/lib/chat/ui";
import { isMonitored } from "#/lib/monitoring/health";
import { cn } from "#/lib/utils";
import { PLACEABLE_ITEMS } from "#/routes/(platform)/facility.$id/-helpers/constants";

const PADDING = 24;
const DEVICE_RADIUS = 16;
const ICON_SIZE = 18;

function viewBox(items: UiFacilityMapItem[]): string {
  const left = Math.min(...items.map((item) => item.x)) - PADDING;
  const top = Math.min(...items.map((item) => item.y)) - PADDING;
  const right = Math.max(...items.map((item) => item.x + item.width)) + PADDING;
  const bottom = Math.max(...items.map((item) => item.y + item.height)) + PADDING;
  return `${left} ${top} ${right - left} ${bottom - top}`;
}

export function FacilityMapCard({ data }: { data: UiFacilityMap }) {
  const [isExpanded, setIsExpanded] = useState(false);

  if (data.items.length === 0) return <ChatCardEmpty icon={MapIcon}>The map is empty.</ChatCardEmpty>;

  return (
    <Dialog onOpenChange={setIsExpanded} open={isExpanded}>
      <ChatCard>
        <div className="flex items-center justify-between border-b py-1 pr-1 pl-4">
          <h3 className="text-sm font-medium">Map</h3>
          <DialogTrigger asChild>
            <Button aria-label="Expand Map" size="icon" variant="ghost">
              <ExpandIcon />
            </Button>
          </DialogTrigger>
        </div>
        <FacilityPlan className="max-h-80" data={data} />
      </ChatCard>
      <DialogContent className="flex h-[calc(100dvh-2rem-var(--concept-notice-height))] flex-col sm:max-w-[min(80rem,calc(100%-2rem))]">
        <DialogHeader>
          <DialogTitle>Map</DialogTitle>
        </DialogHeader>
        <FacilityPlan className="min-h-0 flex-1" data={data} />
      </DialogContent>
    </Dialog>
  );
}

/** A still drawing of the facility map, where each device opens its page. */
function FacilityPlan({ className, data }: { className?: string; data: UiFacilityMap }) {
  const [named, setNamed] = useState<UiFacilityMapItem | null>(null);
  const highlighted = new Set(data.highlightedDeviceIds);

  return (
    <div className={cn("relative flex", className)}>
      <svg aria-label="Facility map" className="min-h-0 w-full" role="group" viewBox={viewBox(data.items)}>
        {data.items.map((item) =>
          item.type === "Zone" ? (
            <g key={item.id}>
              <rect
                className="fill-muted/50 stroke-muted-foreground"
                height={item.height}
                strokeWidth="1.5"
                width={item.width}
                x={item.x}
                y={item.y}
              />
              <text className="fill-foreground font-heading" fontSize="13" x={item.x + 8} y={item.y + item.height - 9}>
                {item.name}
              </text>
            </g>
          ) : (
            <PlanDevice
              isDimmed={highlighted.size > 0 && !highlighted.has(item.id)}
              item={item}
              key={item.id}
              onNamed={setNamed}
            />
          ),
        )}
      </svg>
      {named ? (
        <p
          aria-hidden
          className="pointer-events-none absolute right-2 bottom-2 border bg-popover px-2 py-1 text-xs font-medium"
        >
          {named.name}
        </p>
      ) : null}
    </div>
  );
}

interface PlanDeviceProps {
  isDimmed: boolean;
  item: UiFacilityMapItem;
  onNamed: (item: UiFacilityMapItem | null) => void;
}

function PlanDevice({ isDimmed, item, onNamed }: PlanDeviceProps) {
  const Icon = PLACEABLE_ITEMS.find((candidate) => candidate.label === item.type)?.icon ?? MapIcon;
  const status = deviceStatusStyle(item.status);
  const StatusGlyph = status.icon;
  const x = item.x + item.width / 2;
  const y = item.y + item.height / 2;
  const showsStatus = isMonitored(item.type);

  return (
    <Link
      aria-label={showsStatus ? `${item.name}, ${status.label}` : item.name}
      className="group outline-none"
      onBlur={() => onNamed(null)}
      onFocus={() => onNamed(item)}
      onMouseEnter={() => onNamed(item)}
      onMouseLeave={() => onNamed(null)}
      params={{ id: item.id }}
      style={{ opacity: isDimmed ? 0.45 : 1 }}
      to="/device/$id"
    >
      <circle
        className="fill-card stroke-foreground group-hover:fill-muted group-focus-visible:stroke-[4]"
        cx={x}
        cy={y}
        r={DEVICE_RADIUS}
        strokeWidth="1.5"
      />
      <Icon
        aria-hidden
        className="text-foreground"
        height={ICON_SIZE}
        width={ICON_SIZE}
        x={x - ICON_SIZE / 2}
        y={y - ICON_SIZE / 2}
      />
      {showsStatus && status.tone !== "ok" ? (
        <g color={TONE_COLOR[status.tone]}>
          <circle className="fill-card" cx={x + 12} cy={y - 12} r="9" />
          <StatusGlyph aria-hidden height="16" width="16" x={x + 4} y={y - 20} />
        </g>
      ) : null}
    </Link>
  );
}
