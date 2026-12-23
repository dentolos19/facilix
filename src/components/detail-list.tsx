import type { ReactNode } from "react";

import { cn } from "#/lib/utils";

export interface DetailRow {
  /** Identifiers and addresses, which read best in a fixed-width font. */
  isCode?: boolean;
  label: string;
  value: ReactNode;
}

/** Facts about one thing, as label and value pairs. */
export function DetailList({ className, rows }: { className?: string; rows: DetailRow[] }) {
  return (
    <dl className={cn("divide-y text-xs", className)}>
      {rows.map(({ isCode, label, value }) => (
        <div className="flex items-baseline justify-between gap-4 py-2 first:pt-0 last:pb-0" key={label}>
          <dt className="shrink-0 text-muted-foreground">{label}</dt>
          <dd className={cn("min-w-0 text-right wrap-anywhere", isCode && "font-mono")}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
