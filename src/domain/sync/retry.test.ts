import { describe, expect, it } from "vitest";
import { summarizeSyncStats } from "./retry";

describe("summarizeSyncStats", () => {
  it.each<[string, unknown, string]>([
    [
      "lists non-zero counts in sync order",
      { pads: 2, agencies: 0, launches: 5, rockets: "x" },
      "Synced 5 launches, 2 pads.",
    ],
    [
      "blames the rate limit when nothing was counted",
      { launches: 0, _rate_limited: { launches: 60 }, _skipped: ["pads"] },
      "Already up to date - LL2 rate limit reached before checking further.",
    ],
    [
      "reports skips as nothing new",
      { _skipped: ["launches:budget"] },
      "Already up to date, nothing new from LL2.",
    ],
    ["falls back for an empty run", {}, "Data refreshed."],
    ["falls back for missing stats", null, "Data refreshed."],
  ])("%s", (_, stats, expected) => {
    expect(summarizeSyncStats(stats)).toBe(expected);
  });
});
