import { describe, it, expect } from "vitest";
import type { Launch } from "../../api/types";
import {
  PAST,
  daysFromNow,
  makeAgency,
  makeLaunch,
  makePad,
} from "../../test/factories";
import {
  EMPTY_LAUNCH_FILTERS,
  LAUNCH_FILTERS,
  countActiveFilters,
  getActiveLaunches,
  getActiveLaunchesChronological,
  getFilteredLaunches,
  isFilterVisible,
  type LaunchFilterKey,
  type LaunchFilters,
} from "./filters";
import type { LaunchStage } from "./stages";

const pads = [
  makePad({ id: 1, country_code: "US" }),
  makePad({ id: 2, country_code: "FR" }),
];

/** Every filter off; each case overrides only what it tests. */
const query = (
  launches: Launch[],
  overrides: Partial<Parameters<typeof getFilteredLaunches>[0]> = {},
) => ({
  launches,
  padById: new Map(pads.map((pad) => [pad.id, pad])),
  searchQuery: "",
  filters: EMPTY_LAUNCH_FILTERS,
  timelineEnabled: false,
  timelineDate: null,
  ...overrides,
});

const ids = (launches: Launch[]) => launches.map((launch) => launch.id);

const launches = [
  makeLaunch({
    id: 1,
    name: "Falcon 9 | Starlink",
    mission_name: "Starlink Group 6",
    pad_id: 1,
    agency_id: 7,
    rocket_id: 70,
    orbit: "Low Earth Orbit",
    status: "Launch Successful",
    net: daysFromNow(-3),
  }),
  makeLaunch({
    id: 2,
    name: "Ariane 6 | Galileo",
    pad_id: 2,
    agency_id: 8,
    rocket_id: 80,
    orbit: "Medium Earth Orbit",
    status: "Launch Failure",
    net: daysFromNow(-1),
  }),
  makeLaunch({ id: 3, name: "Unplaced", net: null }),
];

describe("getFilteredLaunches", () => {
  it("returns everything, newest first and undated last, with every filter off", () => {
    expect(ids(getFilteredLaunches(query(launches)))).toEqual([2, 1, 3]);
  });

  it.each<
    [
      string,
      { searchQuery?: string; filters?: Partial<LaunchFilters> },
      number[],
    ]
  >([
    ["search on the launch name", { searchQuery: "ariane" }, [2]],
    ["search on the mission name, any case", { searchQuery: "GROUP 6" }, [1]],
    ["country, via the launch's pad", { filters: { country: "FR" } }, [2]],
    ["agency", { filters: { agency: 7 } }, [1]],
    ["rocket", { filters: { rocket: 80 } }, [2]],
    ["orbit", { filters: { orbit: "Low Earth Orbit" } }, [1]],
    ["outcome", { filters: { status: "Launch Failure" } }, [2]],
    ["lead time", { filters: { schedule: "undated" } }, [3]],
    [
      "search AND filter",
      { searchQuery: "falcon", filters: { country: "FR" } },
      [],
    ],
  ])("narrows by %s", (_, overrides, expected) => {
    const filters = { ...EMPTY_LAUNCH_FILTERS, ...overrides.filters };
    expect(
      ids(getFilteredLaunches(query(launches, { ...overrides, filters }))),
    ).toEqual(expected);
  });

  it("cuts off at the timeline date, inclusive, only while the timeline is on", () => {
    const timelineDate = new Date(launches[0].net ?? "");
    // Undated launches cannot be placed on the timeline at all.
    expect(
      ids(
        getFilteredLaunches(
          query(launches, { timelineEnabled: true, timelineDate }),
        ),
      ),
    ).toEqual([1]);
    expect(getFilteredLaunches(query(launches, { timelineDate }))).toHaveLength(
      3,
    );
  });
});

describe("getActiveLaunches", () => {
  const staged = [
    makeLaunch({ id: 1, status_abbrev: "TBD", net: daysFromNow(9) }),
    makeLaunch({ id: 2, status_abbrev: "Success", net: daysFromNow(-9) }),
    makeLaunch({
      id: 3,
      status_abbrev: "TBD",
      net: daysFromNow(2),
      orbit: "LEO",
    }),
    makeLaunch({ id: 4, status_abbrev: "Success", net: PAST, orbit: "LEO" }),
    makeLaunch({ id: 5, status_abbrev: "Go", net: daysFromNow(6) }),
    makeLaunch({ id: 6, status_abbrev: "Go", net: daysFromNow(1) }),
  ];

  it.each<[LaunchStage, number[], number[]]>([
    // Launches still to fly lead with the soonest; flown ones with the latest.
    ["upcoming", [3, 1], [3, 1]],
    ["decided", [6, 5], [6, 5]],
    ["previous", [4, 2], [2, 4]],
  ])(
    "orders %s as %j; the chronological variant is always oldest first",
    (stage, listed, chronological) => {
      const stageQuery = { ...query(staged), stage };
      expect(ids(getActiveLaunches(stageQuery))).toEqual(listed);
      expect(ids(getActiveLaunchesChronological(stageQuery))).toEqual(
        chronological,
      );
    },
  );

  it("keeps orbit independent of the stage axis", () => {
    // Orbit describes the mission, so the same value has to select across
    // scheduling states rather than only within one bucket.
    const filters = { ...EMPTY_LAUNCH_FILTERS, orbit: "LEO" };
    for (const [stage, expected] of [
      ["upcoming", [3]],
      ["previous", [4]],
    ] as const) {
      expect(
        ids(getActiveLaunches({ ...query(staged, { filters }), stage })),
      ).toEqual(expected);
    }
  });
});

describe("LAUNCH_FILTERS registry", () => {
  const stages: LaunchStage[] = ["upcoming", "decided", "previous"];

  it.each<[LaunchFilterKey, LaunchStage[]]>([
    ["country", stages],
    ["agency", stages],
    ["rocket", stages],
    ["orbit", stages],
    // Outcome only means something once a launch has flown, lead time before.
    ["status", ["previous"]],
    ["schedule", ["upcoming", "decided"]],
  ])("offers %s in %j, and its empty option clears it", (key, visibleIn) => {
    const def = LAUNCH_FILTERS.find((candidate) => candidate.key === key);
    expect(
      stages.filter((stage) => def && isFilterVisible(def, stage)),
    ).toEqual(visibleIn);
    expect(def?.parse("")).toBeNull();
  });

  it("counts visible filters plus the search box, ignoring hidden ones", () => {
    const filters: LaunchFilters = {
      ...EMPTY_LAUNCH_FILTERS,
      agency: 7,
      status: "Launch Successful",
      schedule: "7d",
    };
    expect(countActiveFilters("falcon", filters, "upcoming")).toBe(3);
    expect(countActiveFilters("", filters, "previous")).toBe(2);
    expect(countActiveFilters("", EMPTY_LAUNCH_FILTERS, "decided")).toBe(0);
  });

  it("offers only records that launched, busiest first, labelled with counts", () => {
    const agencyFilter = LAUNCH_FILTERS.find((def) => def.key === "agency");
    const agencies = [
      makeAgency({ id: 7, name: "SpaceX" }),
      makeAgency({ id: 8, name: "Arianespace", abbrev: "ASA" }),
      makeAgency({ id: 9, name: "Never Flew" }),
    ];
    const flown = [7, 8, 8].map((agency_id) => makeLaunch({ agency_id }));
    expect(
      agencyFilter?.options(flown, { ...query([]), agencies, rockets: [] }),
    ).toEqual([
      { value: "8", label: "ASA (2)" },
      { value: "7", label: "SpaceX (1)" },
    ]);
    expect(agencyFilter?.parse("8")).toBe(8);
  });

  it("counts lead-time windows cumulatively and drops the empty ones", () => {
    const scheduleFilter = LAUNCH_FILTERS.find((def) => def.key === "schedule");
    const upcoming = [3, 20, null].map((days) =>
      makeLaunch({ net: days === null ? null : daysFromNow(days) }),
    );
    expect(
      scheduleFilter
        ?.options(upcoming, { ...query([]), agencies: [], rockets: [] })
        .map((option) => option.label),
    ).toEqual([
      "Next 7 days (1)",
      "Next 30 days (2)",
      "Next 90 days (2)",
      "No date set (1)",
    ]);
  });
});
