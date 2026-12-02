import { describe, it, expect } from "vitest";
import type { Launch } from "../../api/types";
import { FUTURE, PAST, makeLaunch } from "../../test/factories";
import {
  getStageCounts,
  isDecidedLaunch,
  isPreviousLaunch,
  isUpcomingLaunch,
  launchesInStage,
  type LaunchStage,
} from "./stages";

const stagesOf = (launch: Launch): LaunchStage[] =>
  [
    isUpcomingLaunch(launch) && "upcoming",
    isDecidedLaunch(launch) && "decided",
    isPreviousLaunch(launch) && "previous",
  ].filter((stage): stage is LaunchStage => Boolean(stage));

type Row = [string | null, LaunchStage[], LaunchStage[], LaunchStage[]];
const FLOWN: LaunchStage[] = ["previous"];
const PENDING: LaunchStage[] = ["upcoming"];

describe("launch stage classification", () => {
  it.each<Row>([
    // Decided wins over Upcoming, so a future Go launch is not counted twice;
    // a past-dated Go is both Decided and Previous, on purpose.
    ["Go", ["decided"], ["decided", "previous"], ["decided"]],
    // A slipped launch whose status still says it is coming stays upcoming.
    ["TBD", PENDING, PENDING, []],
    ["TBC", PENDING, PENDING, []],
    ["Hold", PENDING, PENDING, []],
    ["In Flight", FLOWN, FLOWN, FLOWN],
    ["Success", FLOWN, FLOWN, FLOWN],
    ["Deployed", FLOWN, FLOWN, FLOWN],
    ["Failure", FLOWN, FLOWN, FLOWN],
    ["Partial Failure", FLOWN, FLOWN, FLOWN],
    // Unrecorded status: the date alone decides.
    [null, ["upcoming"], ["previous"], []],
  ])(
    "%s: future %j, past %j, undated %j",
    (status_abbrev, future, past, undated) => {
      const at = (net: string | null) =>
        stagesOf(makeLaunch({ status_abbrev, net }));
      expect([at(FUTURE), at(PAST), at(null)]).toEqual([future, past, undated]);
    },
  );

  it("reads the abbreviation, not the display name", () => {
    const launch = makeLaunch({ status: "Go for Launch", net: FUTURE });
    expect(stagesOf(launch)).toEqual(["upcoming"]);
  });
});

describe("getStageCounts", () => {
  it("each count matches the length of the list its tab renders", () => {
    const launches = [
      makeLaunch({ status_abbrev: "Go", net: FUTURE }),
      makeLaunch({ status_abbrev: "TBD", net: FUTURE }),
      makeLaunch({ status_abbrev: "Success", net: PAST }),
      makeLaunch({ status_abbrev: "Failure", net: PAST }),
      makeLaunch({ status_abbrev: "Hold", net: null }),
      // A past-dated "Go" deliberately counts in two buckets, see below.
      makeLaunch({ status_abbrev: "Go", net: PAST }),
    ];

    const counts = getStageCounts(launches);

    for (const stage of ["upcoming", "decided", "previous"] as const) {
      expect(counts[stage]).toBe(launchesInStage(launches, stage).length);
    }
  });

  it("counts a past-dated Go launch in both Decided and Previous", () => {
    // The predicates overlap on purpose and both tabs list this launch, so the
    // counts must overlap too. Counting with else-if would under-report.
    const overlapping = makeLaunch({ status_abbrev: "Go", net: PAST });
    expect(getStageCounts([overlapping])).toEqual({
      upcoming: 0,
      decided: 1,
      previous: 1,
    });
  });
});
