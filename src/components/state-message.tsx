import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "#/components/ui/empty";

interface StateMessageProps {
  /** What the person can do next. */
  action?: ReactNode;
  className?: string;
  description: ReactNode;
  icon: LucideIcon;
  title: string;
}

/** Stands in for content that is empty or could not be loaded. */
export function StateMessage({
  action,
  className = "min-h-64 border",
  description,
  icon: Icon,
  title,
}: StateMessageProps) {
  return (
    <Empty className={className}>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Icon aria-hidden />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
      {action ? <EmptyContent>{action}</EmptyContent> : null}
    </Empty>
  );
}
