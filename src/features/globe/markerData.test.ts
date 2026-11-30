import { describe, expect, it } from "vitest";
import type { GlobeMode } from "../../entities/kinds";
import {
  makeAgency,
  makeLaunch,
  makePad,
  makeRocket,
} from "../../test/factories";
import { computeAgencyPositions, selectPadsForGlobe } from "./markerData";

const pads = [
  makePad({ id: 1, name: "LC-39A", latitude: 10, longitude: 20 }),
  makePad({ id: 2, name: "SLC-40", latitude: 30, longitude: 40 }),
  makePad({ id: 3, name: "ELA-4", latitude: 5, longitude: -50 }),
];
const launches = [
  makeLaunch({ pad_id: 1, rocket_id: 70, agency_id: 7 }),
  makeLaunch({ pad_id: 1, rocket_id: 70, agency_id: 7 }),
  makeLaunch({ pad_id: 2, rocket_id: 70, agency_id: 7 }),
  makeLaunch({ pad_id: 3, rocket_id: 80, agency_id: 8 }),
  makeLaunch({ pad_id: null, agency_id: 9 }),
];

type PadsInput = Parameters<typeof selectPadsForGlobe>[0];
type Case = Partial<PadsInput> & { mode: GlobeMode };

describe("selectPadsForGlobe", () => {
  const base: Omit<PadsInput, "mode"> = {
    pads,
    launches,
    activeLaunches: [launches[3]],
    padSearchQuery: "",
    timelineEnabled: false,
    selectedRocket: null,
    selectedAgency: null,
  };
  const padIds = (overrides: Case) =>
    selectPadsForGlobe({ ...base, ...overrides }).map((pad) => pad.id);

  it.each<[string, Case, number[]]>([
    ["launches: pads of the filtered launches", { mode: "launches" }, [3]],
    // Markers must not blink in and out under the scrubber.
    [
      "launches on the timeline: every pad",
      { mode: "launches", timelineEnabled: true },
      [1, 2, 3],
    ],
    ["pads: every pad", { mode: "pads" }, [1, 2, 3]],
    ["pads, searched by name", { mode: "pads", padSearchQuery: "slc" }, [2]],
    [
      "pad search only applies in pads mode",
      { mode: "launches", padSearchQuery: "slc" },
      [3],
    ],
    ["rockets, none selected: nothing", { mode: "rockets" }, []],
    [
      "rockets: pads the rocket flew from",
      { mode: "rockets", selectedRocket: makeRocket({ id: 70 }) },
      [1, 2],
    ],
    ["agencies, none selected: nothing", { mode: "agencies" }, []],
    [
      "agencies: pads the agency flew from",
      { mode: "agencies", selectedAgency: makeAgency({ id: 8 }) },
      [3],
    ],
    [
      "a rocket selection is ignored in agencies mode",
      { mode: "agencies", selectedRocket: makeRocket({ id: 70 }) },
      [],
    ],
  ])("%s", (_, input, expected) => {
    expect(padIds(input)).toEqual(expected);
  });
});

describe("computeAgencyPositions", () => {
  it("places each agency at the centroid of its distinct pads", () => {
    const padById = new Map(pads.map((pad) => [pad.id, pad]));
    const agencies = [
      makeAgency({ id: 7, name: "SpaceX", abbrev: "SpX" }),
      makeAgency({ id: 8, name: "Arianespace" }),
      // No located launch, so no position.
      makeAgency({ id: 9, name: "Nowhere" }),
    ];

    // Pad 1 flew twice for agency 7 but must count once, or it drags the centroid.
    expect(computeAgencyPositions(agencies, padById, launches)).toEqual([
      { id: 7, name: "SpaceX", abbrev: "SpX", latitude: 20, longitude: 30 },
      {
        id: 8,
        name: "Arianespace",
        abbrev: undefined,
        latitude: 5,
        longitude: -50,
      },
    ]);
  });
});
