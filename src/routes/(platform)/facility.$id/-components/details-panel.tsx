import type { ReactNode } from "react";

import { ScrollArea } from "#/components/ui/scroll-area";

/** The small capitals that name each part of the panels beside the map. */
export function PanelHeading({ as: Heading = "h3", children }: { as?: "h2" | "h3"; children: ReactNode }) {
  return (
    <Heading className="font-heading text-xs font-medium tracking-wider text-muted-foreground uppercase">
      {children}
    </Heading>
  );
}

/** The frame of every details panel: what is selected, how it is doing, and what can be done with it. */
export function DetailsPanel({
  action,
  badge,
  children,
  heading,
  subtitle,
  title,
}: {
  /** An icon button that opens the page of what is selected. */
  action?: ReactNode;
  badge?: ReactNode;
  children: ReactNode;
  heading: string;
  subtitle: ReactNode;
  title: string;
}) {
  return (
    <ScrollArea className="h-full">
      <div className="flex animate-in flex-col divide-y duration-200 fade-in">
        <header className="flex flex-col gap-3 p-4">
          <PanelHeading as="h2">{heading}</PanelHeading>
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 flex-col items-start gap-1">
              <p className="text-base leading-snug font-medium text-pretty wrap-anywhere">{title}</p>
              <p className="text-xs text-muted-foreground">{subtitle}</p>
              {badge ? <div className="mt-1.5">{badge}</div> : null}
            </div>
            {action}
          </div>
        </header>
        {children}
      </div>
    </ScrollArea>
  );
}

export function DetailsSection({ children, title }: { children: ReactNode; title: string }) {
  return (
    <section className="flex flex-col gap-3 p-4">
      <PanelHeading>{title}</PanelHeading>
      {children}
    </section>
  );
}
