/** Dates, durations, and amounts as people read them, in the viewer's language and time zone. */

type DateInput = Date | number | string;

const TIME: Intl.DateTimeFormatOptions = { hour: "numeric", minute: "2-digit" };
const DAY: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" };

export function formatDate(value: DateInput): string {
  return new Date(value).toLocaleDateString(undefined, { ...DAY, year: "numeric" });
}

/** The time alone for today, with the date before it for any other day. */
export function formatDateTime(value: DateInput, now = new Date()): string {
  const date = new Date(value);
  const isToday = date.toDateString() === now.toDateString();
  return date.toLocaleString(undefined, isToday ? TIME : { ...DAY, ...TIME });
}

/** Like {@link formatDateTime}, to the second, for things that happen within the same minute. */
export function formatMoment(value: DateInput, now = new Date()): string {
  const date = new Date(value);
  const time = { ...TIME, second: "2-digit" } as const;
  return date.toLocaleString(undefined, date.toDateString() === now.toDateString() ? time : { ...DAY, ...time });
}

/** The full date and time to the second, for logs and evidence. */
export function formatExact(value: DateInput): string {
  return new Date(value).toLocaleString(undefined, { ...DAY, ...TIME, second: "2-digit", year: "numeric" });
}

/** The time of day to the second, for lists that name the day above. */
export function formatClock(value: DateInput): string {
  return new Date(value).toLocaleTimeString(undefined, { ...TIME, second: "2-digit" });
}

/** The day alone, such as "Today", "Yesterday", and "Dec 20, 2026". */
export function formatDay(value: DateInput, now = new Date()): string {
  const day = new Date(value).toDateString();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (day === now.toDateString()) return "Today";
  return day === yesterday.toDateString() ? "Yesterday" : formatDate(value);
}

export function formatRelative(value: DateInput, now = new Date()): string {
  const seconds = Math.round((now.getTime() - new Date(value).getTime()) / 1000);
  if (seconds < 60) return "Just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)} hr ago`;
  return formatDateTime(value, now);
}

/** Like {@link formatRelative}, for use inside a sentence. */
export function formatRelativeInline(value: DateInput, now = new Date()): string {
  return formatRelative(value, now).replace("Just now", "just now");
}

export function formatDuration(totalSeconds: number): string {
  const seconds = Math.max(0, Math.round(totalSeconds));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (hours > 0) return minutes > 0 ? `${hours} hr ${minutes} min` : `${hours} hr`;
  if (minutes > 0) return seconds % 60 > 0 ? `${minutes} min ${seconds % 60} sec` : `${minutes} min`;
  return `${seconds} sec`;
}

/** A count with its noun, such as "1 device" and "3 devices". */
export function formatCount(count: number, singular: string, plural = `${singular}s`): string {
  return `${count.toLocaleString()} ${count === 1 ? singular : plural}`;
}

/** What 0 and 1 mean for sensors that only report two states, by the unit they report. */
const BINARY_READINGS: Record<string, [string, string]> = {
  detected: ["Clear", "Detected"],
  leak: ["Dry", "Leak"],
  open: ["Closed", "Open"],
};

/** A value with its unit, such as "24.2°C", "61%", "3.1 mm/s", and "Open". */
export function formatMeasurement(value: number, unit: string | null): string {
  const states = BINARY_READINGS[unit ?? ""];
  if (states && (value === 0 || value === 1)) return states[value];
  const amount = value.toLocaleString(undefined, { maximumFractionDigits: 2 });
  return !unit || /^[°%]/.test(unit) ? `${amount}${unit ?? ""}` : `${amount} ${unit}`;
}

/** Turns an identifier such as "air_quality" into a label such as "Air Quality". */
export function formatLabel(identifier: string): string {
  return identifier
    .split(/[\s:_-]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}
