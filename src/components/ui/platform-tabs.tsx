import { cn } from "#/lib/utils";

interface PlatformTabsProps<Id extends string> {
  tabs: readonly { id: Id; label: string }[];
  activeTab: Id;
  onChange: (id: Id) => void;
}

/** Tab bar for full-page detail views and dialogs. */
export function PlatformTabs<Id extends string>({ tabs, activeTab, onChange }: PlatformTabsProps<Id>) {
  return (
    <div className="flex shrink-0 overflow-x-auto border-b border-border" role="tablist">
      {tabs.map((tab) => (
        <button
          aria-selected={activeTab === tab.id}
          className={cn(
            "relative px-3 py-2 text-[11px] font-medium tracking-wider uppercase transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset pointer-coarse:min-h-10",
            activeTab === tab.id ? "text-foreground" : "text-muted-foreground hover:text-foreground",
          )}
          key={tab.id}
          onClick={() => onChange(tab.id)}
          role="tab"
          type="button"
        >
          {tab.label}
          {activeTab === tab.id && <span className="absolute right-0 bottom-0 left-0 h-px bg-foreground" />}
        </button>
      ))}
    </div>
  );
}
