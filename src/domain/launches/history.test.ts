import { describe, it, expect } from "vitest";
import type { Launch } from "../../api/types";
import { getLaunchYearHistogram } from "./history";

function launch(overrides: Partial<Launch> & { id: number }): Launch {
  return { name: `L${overrides.id}`, ...overrides };
}

describe("getLaunchYearHistogram", () => {
  it("counts launches into their calendar year", () => {
    const buckets = getLaunchYearHistogram([
      launch({ id: 1, net: "1969-07-16T13:32:00Z" }),
      launch({ id: 2, net: "1969-11-14T16:22:00Z" }),
      launch({ id: 3, net: "1971-01-31T21:03:00Z" }),
    ]);

    expect(buckets.find((b) => b.year === 1969)?.count).toBe(2);
    expect(buckets.find((b) => b.year === 1971)?.count).toBe(1);
  });

  it("fills quiet years rather than skipping them", () => {
    // A gapless axis is the whole point: skipping empty years would compress
    // a quiet decade to the same width as a busy one and hide the shape.
    const buckets = getLaunchYearHistogram([
      launch({ id: 1, net: "1969-07-16T00:00:00Z" }),
      launch({ id: 2, net: "1972-04-16T00:00:00Z" }),
    ]);

    expect(buckets.map((b) => b.year)).toEqual([1969, 1970, 1971, 1972]);
    expect(buckets.find((b) => b.year === 1970)?.count).toBe(0);
  });

  it("ignores launches with no usable date", () => {
    const buckets = getLaunchYearHistogram([
      launch({ id: 1, net: "1969-07-16T00:00:00Z" }),
      launch({ id: 2, net: null }),
      launch({ id: 3, net: "not a date" }),
    ]);

    expect(buckets).toHaveLength(1);
    expect(buckets[0]).toEqual({ year: 1969, count: 1 });
  });

  it("returns nothing when no launch has a date", () => {
    expect(getLaunchYearHistogram([launch({ id: 1, net: null })])).toEqual([]);
    expect(getLaunchYearHistogram([])).toEqual([]);
  });
});
