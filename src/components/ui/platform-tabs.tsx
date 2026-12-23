import type { LucideIcon } from "lucide-react";

import { cn } from "#/lib/utils";

interface PlatformTabsProps<Id extends string> {
  activeTab: Id;
  className?: string;
  /** Names the tab bar when a page has more than one. */
  label?: string;
  onChange: (id: Id) => void;
  tabs: readonly { count?: number; icon?: LucideIcon; id: Id; label: string }[];
}

const MOVES: Record<string, (index: number, count: number) => number> = {
  ArrowLeft: (index, count) => (index - 1 + count) % count,
  ArrowRight: (index, count) => (index + 1) % count,
  End: (_, count) => count - 1,
  Home: () => 0,
};

/** Tab bar for full-page detail views, panels, and dialogs. */
export function PlatformTabs<Id extends string>({
  activeTab,
  className,
  label,
  onChange,
  tabs,
}: PlatformTabsProps<Id>) {
  return (
    <div
      aria-label={label}
      className={cn("flex shrink-0 overflow-x-auto border-b border-border", className)}
      onKeyDown={(event) => {
        const index = MOVES[event.key]?.(
          tabs.findIndex((tab) => tab.id === activeTab),
          tabs.length,
        );
        if (index === undefined) return;
        event.preventDefault();
        onChange(tabs[index].id);
        event.currentTarget.querySelectorAll<HTMLElement>("[role=tab]")[index]?.focus();
      }}
      role="tablist"
    >
      {tabs.map(({ count, icon: Icon, id, label: tabLabel }) => {
        const isActive = activeTab === id;
        return (
          <button
            aria-selected={isActive}
            className={cn(
              "relative flex h-10 shrink-0 items-center gap-1.5 px-3 text-xs font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset pointer-coarse:h-11",
              isActive ? "text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
            key={id}
            onClick={() => onChange(id)}
            role="tab"
            tabIndex={isActive ? 0 : -1}
            type="button"
          >
            {Icon ? <Icon aria-hidden className="size-4" /> : null}
            {tabLabel}
            {count === undefined ? null : <span className="text-muted-foreground tabular-nums">{count}</span>}
            {isActive ? <span className="absolute inset-x-0 bottom-0 h-0.5 bg-foreground" /> : null}
          </button>
        );
      })}
    </div>
  );
}
