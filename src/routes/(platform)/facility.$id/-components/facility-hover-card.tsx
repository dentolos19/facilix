"use client";

import { useCallback, useEffect, useRef } from "react";

import { getFacilityHoverDetails } from "#/routes/(platform)/facility.$id/-helpers/hover-details";
import type { PlacedItem } from "#/routes/(platform)/facility.$id/-helpers/types";

interface FacilityHoverCardProps {
  item: PlacedItem | null;
  x: number;
  y: number;
  containerRef: React.RefObject<HTMLElement | null>;
}

export function FacilityHoverCard({ item, x, y, containerRef }: FacilityHoverCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);

  const clampPosition = useCallback(
    (cx: number, cy: number) => {
      const card = cardRef.current;
      const container = containerRef.current;
      if (!card || !container) return { x: cx, y: cy };

      const containerRect = container.getBoundingClientRect();
      const cardW = card.offsetWidth;
      const cardH = card.offsetHeight;
      const margin = 8;

      let px = cx + 12;
      let py = cy + 12;

      if (px + cardW > containerRect.right - margin) {
        px = cx - cardW - 12;
      }
      if (py + cardH > containerRect.bottom - margin) {
        py = cy - cardH - 12;
      }
      if (px < containerRect.left + margin) {
        px = containerRect.left + margin;
      }
      if (py < containerRect.top + margin) {
        py = containerRect.top + margin;
      }

      return { x: px - containerRect.left, y: py - containerRect.top };
    },
    [containerRef],
  );

  useEffect(() => {
    const clamped = clampPosition(x, y);
    const card = cardRef.current;
    if (!card) return;
    card.style.left = `${clamped.x}px`;
    card.style.top = `${clamped.y}px`;
  }, [x, y, clampPosition]);

  if (!item) return null;

  const details = getFacilityHoverDetails(item);

  return (
    <div
      className="pointer-events-none absolute z-40 max-w-[260px] min-w-[180px] rounded-none border border-border bg-background p-2.5 shadow-md"
      ref={cardRef}
      style={{
        left: x,
        top: y,
        opacity: item ? 1 : 0,
      }}
    >
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-xs font-medium text-foreground">{details.name}</span>
          <span className="shrink-0 text-[10px] text-muted-foreground">{details.subtitle}</span>
        </div>
        <div className="flex flex-col gap-0.5">
          {details.rows.map((row) => (
            <div className="flex items-center justify-between gap-2" key={row.label}>
              <span className="shrink-0 text-[10px] text-muted-foreground">{row.label}</span>
              <span className="truncate text-right text-[10px] text-foreground/70">{row.value}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
