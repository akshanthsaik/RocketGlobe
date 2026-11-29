import { describe, it, expect } from "vitest";
import type { Launch } from "../../api/types";
import {
  getDecidedLaunches,
  getPreviousLaunches,
  getStageCounts,
  getUpcomingLaunches,
  isDecidedLaunch,
  isPreviousLaunch,
  isUpcomingLaunch,
} from "./stages";

function launch(overrides: Partial<Launch> & { id: number }): Launch {
  return { name: `L${overrides.id}`, ...overrides };
}

const future = new Date(Date.now() + 1000 * 60 * 60 * 24).toISOString();
const past = new Date(Date.now() - 1000 * 60 * 60 * 24).toISOString();

describe("launch status classification", () => {
  it("a future Go launch is Decided, not Upcoming (regression: no double-count)", () => {
    const l = launch({ id: 1, status_abbrev: "Go", net: future });
    expect(isDecidedLaunch(l)).toBe(true);
    expect(isUpcomingLaunch(l)).toBe(false);
  });

  it("a future TBD launch is Upcoming, not Decided", () => {
    const l = launch({ id: 2, status_abbrev: "TBD", net: future });
    expect(isUpcomingLaunch(l)).toBe(true);
    expect(isDecidedLaunch(l)).toBe(false);
  });

  it("a past Success launch is Previous", () => {
    const l = launch({ id: 3, status_abbrev: "Success", net: past });
    expect(isPreviousLaunch(l)).toBe(true);
    expect(isUpcomingLaunch(l)).toBe(false);
  });
});

describe("getStageCounts", () => {
  it("each count matches the length of the list its tab renders", () => {
    const launches = [
      launch({ id: 1, status_abbrev: "Go", net: future }),
      launch({ id: 2, status_abbrev: "TBD", net: future }),
      launch({ id: 3, status_abbrev: "Success", net: past }),
      launch({ id: 4, status_abbrev: "Failure", net: past }),
      // A past-dated "Go" — deliberately counts in two buckets, see below.
      launch({ id: 5, status_abbrev: "Go", net: past }),
    ];

    const counts = getStageCounts(launches);

    expect(counts.upcoming).toBe(getUpcomingLaunches(launches).length);
    expect(counts.decided).toBe(getDecidedLaunches(launches).length);
    expect(counts.previous).toBe(getPreviousLaunches(launches).length);
  });

  it("counts a past-dated Go launch in both Decided and Previous", () => {
    // The predicates overlap on purpose and both tabs list this launch, so the
    // counts must overlap too. Counting with else-if would under-report.
    const overlapping = launch({ id: 1, status_abbrev: "Go", net: past });
    expect(isDecidedLaunch(overlapping)).toBe(true);
    expect(isPreviousLaunch(overlapping)).toBe(true);

    const counts = getStageCounts([overlapping]);
    expect(counts.decided).toBe(1);
    expect(counts.previous).toBe(1);
    expect(counts.upcoming).toBe(0);
  });
});
