import { expect, test } from "bun:test";

import {
  formatCount,
  formatDate,
  formatDateTime,
  formatDay,
  formatDuration,
  formatLabel,
  formatMeasurement,
  formatRelative,
  formatRelativeInline,
} from "#/lib/format";

const NOW = new Date(2026, 11, 20, 15, 0);
const before = (seconds: number) => new Date(NOW.getTime() - seconds * 1000);

test("times read as people say them", () => {
  expect(formatRelative(before(5), NOW)).toBe("Just now");
  expect(formatRelative(before(61), NOW)).toBe("1 min ago");
  expect(formatRelative(before(7300), NOW)).toBe("2 hr ago");
  expect(formatRelative(before(3 * 86_400), NOW)).toBe(formatDateTime(before(3 * 86_400), NOW));
  // Only "just now" changes inside a sentence. A month keeps its capital.
  expect(formatRelativeInline(before(5), NOW)).toBe("just now");
  expect(formatRelativeInline(before(3 * 86_400), NOW)).toBe(formatRelative(before(3 * 86_400), NOW));
});

test("days are named by the calendar, not by how many hours have passed", () => {
  expect(formatDay(new Date(2026, 11, 20, 0, 0), NOW)).toBe("Today");
  expect(formatDay(new Date(2026, 11, 19, 23, 59), NOW)).toBe("Yesterday");
  expect(formatDay(new Date(2026, 11, 19, 0, 0), NOW)).toBe("Yesterday");
  expect(formatDay(new Date(2026, 11, 18, 23, 59), NOW)).toBe(formatDate(new Date(2026, 11, 18)));
  const newYear = new Date(2027, 0, 1, 1, 0);
  expect(formatDay(new Date(2026, 11, 31, 23, 0), newYear)).toBe("Yesterday");
});

test("durations leave out empty parts", () => {
  expect(formatDuration(30)).toBe("30 sec");
  expect(formatDuration(60)).toBe("1 min");
  expect(formatDuration(90)).toBe("1 min 30 sec");
  expect(formatDuration(3600)).toBe("1 hr");
  expect(formatDuration(5400)).toBe("1 hr 30 min");
});

test("measurements carry their unit, and two-state sensors say what they mean", () => {
  expect(formatMeasurement(24.2, "°C")).toBe("24.2°C");
  expect(formatMeasurement(3.123, "mm/s")).toBe("3.12 mm/s");
  expect(formatMeasurement(7, null)).toBe("7");
  expect(formatMeasurement(1, "open")).toBe("Open");
  expect(formatMeasurement(0, "leak")).toBe("Dry");
});

test("counts and identifiers become words", () => {
  expect(formatCount(1, "device")).toBe("1 device");
  expect(formatCount(0, "anomaly", "anomalies")).toBe("0 anomalies");
  expect(formatLabel("air_quality")).toBe("Air Quality");
});
