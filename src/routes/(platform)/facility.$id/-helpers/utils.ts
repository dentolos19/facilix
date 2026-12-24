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

function luminance(hex: string): number {
  const [red, green, blue] = parseHex(hex).map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** How much two hex colors differ, from 1 to 21. Text needs 4.5. */
export function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

/** The nearest shade of a color that can be read on its own tint, on a dark or a light page. */
export function readableHex(hex: string, isDark: boolean): string {
  const background = isDark ? darkenHex(hex, 0.8) : lightenHex(hex, 0.85);
  for (let amount = 0; amount < 1; amount += 0.05) {
    const shade = isDark ? lightenHex(hex, amount) : darkenHex(hex, amount);
    if (contrast(shade, background) >= 4.5) return shade;
  }
  return isDark ? "#ffffff" : "#000000";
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
