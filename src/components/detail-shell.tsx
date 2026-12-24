import { Link } from "@tanstack/react-router";
import { ArrowLeftIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "#/components/ui/button";
import { PlatformTabs } from "#/components/ui/platform-tabs";
import { cn } from "#/lib/utils";

interface DetailShellProps<Tab extends string> {
  /** Controls at the end of the header. */
  actions?: ReactNode;
  activeTab?: Tab;
  /** The status next to the title. */
  badge?: ReactNode;
  children: ReactNode;
  contentClassName?: string;
  facilityId: string;
  onTabChange?: (tab: Tab) => void;
  subtitle: ReactNode;
  tabs?: readonly { id: Tab; label: string }[];
  title: ReactNode;
}

/** A full page about one facility or device: what it is, how it is doing, and its views as tabs. */
export function DetailShell<Tab extends string>({
  actions,
  activeTab,
  badge,
  children,
  contentClassName,
  facilityId,
  onTabChange,
  subtitle,
  tabs,
  title,
}: DetailShellProps<Tab>) {
  const content = "min-h-0 flex-1 overflow-y-auto";
  return (
    <main className="flex h-dvh min-w-0 flex-col overflow-hidden [view-transition-name:content]">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b px-2 sm:gap-3 sm:px-3">
        <Button asChild size="icon" variant="ghost">
          <Link aria-label="Back to the facility map" params={{ id: facilityId }} to="/facility/$id">
            <ArrowLeftIcon />
          </Link>
        </Button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-heading text-sm leading-tight font-semibold md:text-base md:leading-tight">
            {title}
          </h1>
          {/* On a phone the status joins the line below, which leaves the title its width. */}
          <div className="flex min-w-0 items-center gap-2 max-sm:mt-0.5">
            {badge ? <span className="flex shrink-0 sm:hidden">{badge}</span> : null}
            <p className="truncate text-xs text-muted-foreground">{subtitle}</p>
          </div>
        </div>
        {badge ? <span className="flex shrink-0 max-sm:hidden">{badge}</span> : null}
        {actions}
      </header>
      {tabs && activeTab && onTabChange ? (
        <>
          <PlatformTabs activeTab={activeTab} onChange={onTabChange} tabs={tabs} />
          <div
            aria-label={tabs.find(({ id }) => id === activeTab)?.label}
            className={cn(content, contentClassName)}
            role="tabpanel"
          >
            {children}
          </div>
        </>
      ) : (
        <div className={cn(content, contentClassName)}>{children}</div>
      )}
    </main>
  );
}
