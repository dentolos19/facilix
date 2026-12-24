import type { StatusTone } from "#/components/status-indicator";

function parseHex(hex: string): number[] {
  const digits = hex.replace("#", "");
  return [0, 2, 4].map((start) => parseInt(digits.slice(start, start + 2), 16));
}

function mixHex(hex: string, target: number, amount: number): string {
  const channels = parseHex(hex).map((channel) => Math.round(channel + (target - channel) * amount));
  return `#${channels.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}

export function hexToRgba(hex: string, alpha: number): string {
  return `rgba(${parseHex(hex).join(",")},${alpha})`;
}

/** Mixes a hex color with black. */
export function darkenHex(hex: string, amount: number): string {
  return mixHex(hex, 0, amount);
}

/** Mixes a hex color with white. */
export function lightenHex(hex: string, amount: number): string {
  return mixHex(hex, 255, amount);
}

/** Theme colors as the canvas needs them, because it cannot read CSS variables. */
export type CanvasColors = Record<"background" | "foreground" | StatusTone, string>;

export function getCanvasColors(): CanvasColors {
  const style = getComputedStyle(document.documentElement);
  const read = (name: string) => style.getPropertyValue(name).trim();
  return {
    background: read("--background"),
    critical: read("--destructive"),
    foreground: read("--foreground"),
    info: read("--info"),
    neutral: read("--muted-foreground"),
    ok: read("--ok"),
    warning: read("--warning"),
  };
}
