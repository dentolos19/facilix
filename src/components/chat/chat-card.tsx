import type { LucideIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import { Button } from "#/components/ui/button";
import { cn } from "#/lib/utils";

/** The frame of everything the assistant shows beside its text. */
export function ChatCard({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("w-full overflow-hidden border bg-card text-card-foreground", className)}>{children}</div>;
}

export function ChatCardEmpty({ icon: Icon, children }: { icon: LucideIcon; children: string }) {
  return (
    <ChatCard className="flex items-center gap-2 px-4 py-3 text-sm text-muted-foreground">
      <Icon aria-hidden className="size-4 shrink-0" />
      {children}
    </ChatCard>
  );
}

interface ChatCardListProps<T> {
  items: T[];
  /** How many show until the person asks for the rest. */
  limit: number;
  renderItem: (item: T) => ReactNode;
}

export function ChatCardList<T extends { id: string }>({ items, limit, renderItem }: ChatCardListProps<T>) {
  const [isExpanded, setIsExpanded] = useState(false);
  const shown = isExpanded ? items : items.slice(0, limit);

  return (
    <ChatCard>
      <ul className="divide-y">
        {shown.map((item) => (
          <li key={item.id}>{renderItem(item)}</li>
        ))}
      </ul>
      {items.length > limit ? (
        <Button className="w-full border-t border-t-border" onClick={() => setIsExpanded(!isExpanded)} variant="ghost">
          {isExpanded ? "Show Fewer" : `Show All ${items.length}`}
        </Button>
      ) : null}
    </ChatCard>
  );
}
