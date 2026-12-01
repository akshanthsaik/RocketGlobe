import { describe, expect, it } from "vitest";
import { formatTimeAgo } from "./format";

const NOW = Date.parse("2026-12-01T12:00:00Z");
const before = (ms: number) => new Date(NOW - ms).toISOString();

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
