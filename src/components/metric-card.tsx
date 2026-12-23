import type { LucideIcon } from "lucide-react";

import { type StatusTone, TONE_TEXT } from "#/components/status-indicator";
import { Card, CardContent, CardDescription, CardHeader } from "#/components/ui/card";
import { cn } from "#/lib/utils";

interface MetricCardProps {
  detail: string;
  icon: LucideIcon;
  label: string;
  /** Colors the icon when the figure needs attention. The detail says why. */
  tone?: StatusTone;
  value: string;
}

export function MetricCard({ detail, icon: Icon, label, tone = "neutral", value }: MetricCardProps) {
  return (
    <Card size="sm">
      <CardHeader>
        <CardDescription className="flex items-center gap-1.5">
          <Icon aria-hidden className={cn("size-4 shrink-0", TONE_TEXT[tone])} />
          {label}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <p className="font-heading text-2xl font-semibold tracking-tight tabular-nums">{value}</p>
        <p className="text-muted-foreground">{detail}</p>
      </CardContent>
    </Card>
  );
}
