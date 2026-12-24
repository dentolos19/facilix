import type { ReactNode } from "react";

import { SidebarTrigger } from "#/components/ui/sidebar";

interface PlatformPageHeaderProps {
  children?: ReactNode;
  description?: string;
  title: string;
}

export function PlatformPageHeader({ children, description, title }: PlatformPageHeaderProps) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
      <div className="flex min-w-0 flex-1 basis-56 items-center gap-2">
        <SidebarTrigger className="-ml-2 md:hidden" />
        <div className="min-w-0">
          <h1 className="font-heading text-xl font-semibold tracking-tight">{title}</h1>
          {description ? <p className="text-xs text-muted-foreground">{description}</p> : null}
        </div>
      </div>
      {/* On a phone, filters take a row of their own, while a single button stays beside the title. */}
      {children ? (
        <div className="flex flex-wrap items-center gap-2 max-sm:has-data-[slot=toggle-group]:w-full">{children}</div>
      ) : null}
    </header>
  );
}
