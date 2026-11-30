import { describe, it, expect, vi } from "vitest";
import { makeLaunch } from "../../test/factories";
import {
  computeTimelineRange,
  getLaunchYearHistogram,
  getTimelineLaunches,
  peakLaunchYearCount,
} from "./history";

const dated = (...nets: (string | null)[]) =>
  nets.map((net) => makeLaunch({ net }));

describe("computeTimelineRange", () => {
  it("spans the earliest dated launch to now", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-01T00:00:00Z"));

    const range = computeTimelineRange(
      dated("1970-01-01T00:00:00Z", "1957-10-04T19:28:00Z", null, "nope"),
    );
    expect(range?.map((d) => d.toISOString())).toEqual([
      "1957-10-04T19:28:00.000Z",
      "2026-06-01T00:00:00.000Z",
    ]);
  });

  it("is null when no launch has a usable date", () => {
    expect(computeTimelineRange(dated(null, "not a date"))).toBeNull();
  });
});

describe("getLaunchYearHistogram", () => {
  it("counts launches into their calendar year", () => {
    const buckets = getLaunchYearHistogram(
      dated(
        "1969-07-16T13:32:00Z",
        "1969-11-14T16:22:00Z",
        "1971-06-30T12:00:00Z",
      ),
    );

    expect(buckets.find((b) => b.year === 1969)?.count).toBe(2);
    expect(buckets.find((b) => b.year === 1971)?.count).toBe(1);
    expect(peakLaunchYearCount(buckets)).toBe(2);
  });

  it("fills quiet years rather than skipping them", () => {
    // A gapless axis is the whole point: skipping empty years would compress
    // a quiet decade to the same width as a busy one and hide the shape.
    const buckets = getLaunchYearHistogram(
      dated("1969-07-16T12:00:00Z", "1972-04-16T12:00:00Z"),
    );

    expect(buckets.map((b) => b.year)).toEqual([1969, 1970, 1971, 1972]);
    expect(buckets.find((b) => b.year === 1970)?.count).toBe(0);
  });

  it("ignores launches with no usable date", () => {
    const buckets = getLaunchYearHistogram(
      dated("1969-07-16T12:00:00Z", null, "not a date"),
    );
    expect(buckets).toEqual([{ year: 1969, count: 1 }]);
  });

  it("returns nothing when no launch has a date", () => {
    expect(getLaunchYearHistogram(dated(null))).toEqual([]);
    expect(getLaunchYearHistogram([])).toEqual([]);
    expect(peakLaunchYearCount([])).toBe(0);
  });
});

describe("getTimelineLaunches", () => {
  it("keeps dated launches only, oldest first", () => {
    const launches = [
      makeLaunch({ id: 1, net: "2000-01-01T00:00:00Z" }),
      makeLaunch({ id: 2, net: null }),
      makeLaunch({ id: 3, net: "1990-01-01T00:00:00Z" }),
    ];
    expect(getTimelineLaunches(launches).map((l) => l.id)).toEqual([3, 1]);
  });
});
