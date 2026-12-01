import { describe, expect, it } from "vitest";
import { formatCountdown, formatDateParts, formatTimeAgo } from "./format";

const NOW = Date.parse("2026-12-01T12:00:00Z");
const before = (ms: number) => new Date(NOW - ms).toISOString();
const after = (ms: number) => new Date(NOW + ms).toISOString();

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

describe("formatCountdown", () => {
  it.each([
    [after(3 * DAY + 4 * HOUR + 59 * MINUTE), "T−3d 4h"],
    [after(2 * DAY + 30 * MINUTE), "T−2d 0h"],
    [after(DAY), "T−1d 0h"],
    [after(DAY - SECOND), "T−23h 59m"],
    [after(3 * HOUR + 12 * MINUTE + 59 * SECOND), "T−3h 12m"],
    [after(HOUR), "T−1h 0m"],
    [after(12 * MINUTE + 30 * SECOND + 999), "T−12m 30s"],
    [after(45 * SECOND), "T−0m 45s"],
    [after(0), "T−0"],
    [before(5 * MINUTE), "T−0"],
  ])("%s reads as %s", (iso, expected) => {
    expect(formatCountdown(iso, NOW)).toBe(expected);
  });

  it("rejects an unparseable date", () => {
    expect(formatCountdown("soon", NOW)).toBe("Invalid Date");
  });
});

describe("formatTimeAgo", () => {
  it.each([
    [before(20_000), "just now"],
    [before(5 * 60_000), "5 min ago"],
    [before(3 * 3_600_000 + 59 * 60_000), "3 h ago"],
    [before(26 * 3_600_000), "1 day ago"],
    [before(6 * 86_400_000), "6 days ago"],
  ])("%s reads as %s", (iso, expected) => {
    expect(formatTimeAgo(iso, NOW)).toBe(expected);
  });

  it("falls back to the date after a week", () => {
    expect(formatTimeAgo("2026-11-01T12:00:00Z", NOW)).toMatch(/Nov 1, 2026/);
  });
});

describe("formatDateParts", () => {
  // Built from local fields, so the expectations hold in any time zone.
  const local = (...args: [number, number, number, number, number]) =>
    new Date(...args).toISOString();

  it("splits a date into day, month, year and 24-hour local time", () => {
    expect(formatDateParts(local(2026, 7, 30, 14, 32))).toEqual({
      day: "30",
      month: "Aug",
      year: "2026",
      time: "14:32",
    });
  });

  it("pads the time but not the day", () => {
    expect(formatDateParts(local(1957, 9, 4, 7, 5))).toMatchObject({
      day: "4",
      month: "Oct",
      time: "07:05",
    });
  });

  it.each([null, undefined, "", "soon"])("returns null for %s", (value) => {
    expect(formatDateParts(value)).toBeNull();
  });
});
