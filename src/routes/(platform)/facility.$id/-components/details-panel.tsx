import type { ReactNode } from "react";

import { ScrollArea } from "#/components/ui/scroll-area";

/** The frame of every details panel: what is selected, how it is doing, and what can be done with it. */
export function DetailsPanel({
  action,
  badge,
  children,
  subtitle,
  title,
}: {
  action?: ReactNode;
  badge?: ReactNode;
  children: ReactNode;
  subtitle: ReactNode;
  title: string;
}) {
  return (
    <ScrollArea className="h-full">
      <div className="divide-y">
        <header className="flex flex-col items-start gap-2 p-4">
          {badge}
          <div>
            <h2 className="font-heading text-base leading-snug font-medium wrap-anywhere md:text-sm md:leading-snug">
              {title}
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>
          </div>
          {action}
        </header>
        {children}
      </div>
    </ScrollArea>
  );
}

export function DetailsSection({ children, title }: { children: ReactNode; title: string }) {
  return (
    <section className="p-4">
      <h3 className="mb-2 font-heading text-xs font-medium">{title}</h3>
      {children}
    </section>
  );
}
