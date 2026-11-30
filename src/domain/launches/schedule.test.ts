import { describe, it, expect } from "vitest";
import { daysFromNow, makeLaunch } from "../../test/factories";
import {
  SCHEDULE_WINDOWS,
  matchesScheduleWindow,
  type ScheduleWindow,
} from "./schedule";

const NOW = Date.UTC(2026, 0, 1);

describe("matchesScheduleWindow", () => {
  it.each<[string, string | null, ScheduleWindow[]]>([
    // Buckets are cumulative horizons, not disjoint ranges.
    ["three days out", daysFromNow(3, NOW), ["7d", "30d", "90d"]],
    ["exactly seven days out", daysFromNow(7, NOW), ["7d", "30d", "90d"]],
    ["45 days out", daysFromNow(45, NOW), ["90d"]],
    ["exactly 90 days out", daysFromNow(90, NOW), ["90d"]],
    ["200 days out", daysFromNow(200, NOW), ["beyond"]],
    // A slipped launch still classified as upcoming has a date in the past.
    // It has to land somewhere, and "imminent" is the honest reading.
    ["two days overdue", daysFromNow(-2, NOW), ["7d", "30d", "90d"]],
    ["with no date", null, ["undated"]],
    // Unparseable dates are undated rather than a thrown error.
    ["with an unparseable date", "not a date", ["undated"]],
  ])("puts a launch %s in %j only", (_, net, expected) => {
    const launch = makeLaunch({ net });
    const windows = SCHEDULE_WINDOWS.map((w) => w.value).filter((window) =>
      matchesScheduleWindow(launch, window, NOW),
    );
    expect(windows).toEqual(expected);
  });
});
