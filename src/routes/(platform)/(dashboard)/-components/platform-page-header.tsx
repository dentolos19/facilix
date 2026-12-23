import type { ReactNode } from "react";

import { SidebarTrigger } from "#/components/ui/sidebar";
import { cn } from "#/lib/utils";

interface PlatformPageHeaderProps {
  title: string;
  description?: string;
  children?: ReactNode;
  className?: string;
}

export function PlatformPageHeader({ title, description, children, className }: PlatformPageHeaderProps) {
  return (
    <div className={cn("flex flex-wrap items-center justify-between gap-4", className)}>
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <SidebarTrigger className="md:hidden" />
        <div className="min-w-0">
          <h1 className="font-heading text-lg font-medium tracking-tight">{title}</h1>
          {description && <p className="text-xs text-muted-foreground">{description}</p>}
        </div>
      </div>
      {children && <div className="flex shrink-0 items-center gap-2">{children}</div>}
    </div>
  );
}
