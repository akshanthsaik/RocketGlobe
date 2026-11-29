import { describe, it, expect } from "vitest";
import type { Agency, Launch, Pad, Rocket } from "../../../api/types";
import {
  DEFAULT_FOCUS_PRIORITY,
  cameraIntentsEqual,
  mostUsedPadIdForRocket,
  nextFocusPriority,
  pickCameraIntent,
  resolveCameraCandidates,
  type CameraCandidateInput,
} from "./cameraIntent";

const pad = (id: number, name: string): Pad => ({
  id,
  name,
  latitude: 0,
  longitude: 0,
  total_launch_count: 0,
});

const agency = (id: number, name: string): Agency => ({
  id,
  name,
  is_active: true,
});

const rocket = (id: number, name: string): Rocket => ({
  id,
  name,
  is_active: true,
});

const launch = (id: number, fields: Partial<Launch> = {}): Launch => ({
  id,
  name: `Launch ${id}`,
  ...fields,
});

const PADS = new Map([
  [1, pad(1, "LC-39A")],
  [2, pad(2, "SLC-40")],
]);
const AGENCIES = new Map([[7, agency(7, "SpaceX")]]);

const baseInput = (
  overrides: Partial<CameraCandidateInput> = {},
): CameraCandidateInput => ({
  globeMode: "launches",
  selectedLaunch: null,
  selectedPad: null,
  selectedRocket: null,
  timelineEnabled: false,
  timelineLaunches: [],
  launches: [],
  padById: PADS,
  agencyById: AGENCIES,
  ...overrides,
});

describe("resolveCameraCandidates", () => {
  it("resolves a selected launch to its pad, naming the operating agency", () => {
    const candidates = resolveCameraCandidates(
      baseInput({ selectedLaunch: launch(1, { pad_id: 1, agency_id: 7 }) }),
    );
    expect(candidates.launch).toEqual({
      padId: 1,
      padName: "LC-39A",
      agencyName: "SpaceX",
    });
  });

  it("leaves a pad focus without an agency name", () => {
    // A pad carries no operator of its own, so the focus card has nothing
    // truthful to put on the agency line.
    const candidates = resolveCameraCandidates(
      baseInput({ selectedPad: pad(2, "SLC-40") }),
    );
    expect(candidates.pad).toEqual({
      padId: 2,
      padName: "SLC-40",
      agencyName: null,
    });
  });

  it("ignores a launch whose pad is not loaded", () => {
    const candidates = resolveCameraCandidates(
      baseInput({ selectedLaunch: launch(1, { pad_id: 999 }) }),
    );
    expect(candidates.launch).toBeNull();
  });

  it("only offers a rocket target in rockets mode", () => {
    const launches = [
      launch(1, { rocket_id: 5, pad_id: 1 }),
      launch(2, { rocket_id: 5, pad_id: 1 }),
      launch(3, { rocket_id: 5, pad_id: 2 }),
    ];
    const selectedRocket = rocket(5, "Falcon 9");

    expect(
      resolveCameraCandidates(
        baseInput({ globeMode: "launches", selectedRocket, launches }),
      ).rocket,
    ).toBeNull();

    expect(
      resolveCameraCandidates(
        baseInput({ globeMode: "rockets", selectedRocket, launches }),
      ).rocket,
    ).toEqual({ padId: 1, padName: "LC-39A", agencyName: null });
  });

  it("only offers a timeline target while the timeline is on in launches mode", () => {
    const timelineLaunches = [
      launch(1, { pad_id: 1 }),
      launch(2, { pad_id: 2, agency_id: 7 }),
    ];

    expect(
      resolveCameraCandidates(
        baseInput({ timelineEnabled: false, timelineLaunches }),
      ).timeline,
    ).toBeNull();

    // The newest launch at or before the current date is the one being shown.
    expect(
      resolveCameraCandidates(
        baseInput({ timelineEnabled: true, timelineLaunches }),
      ).timeline,
    ).toEqual({ padId: 2, padName: "SLC-40", agencyName: null });
  });
});

describe("mostUsedPadIdForRocket", () => {
  it("picks the pad the rocket has flown from most, not a centroid", () => {
    const launches = [
      launch(1, { rocket_id: 5, pad_id: 2 }),
      launch(2, { rocket_id: 5, pad_id: 1 }),
      launch(3, { rocket_id: 5, pad_id: 1 }),
      launch(4, { rocket_id: 9, pad_id: 2 }),
    ];
    expect(mostUsedPadIdForRocket(launches, 5)).toBe(1);
  });

  it("returns null when the rocket has no located launches", () => {
    expect(mostUsedPadIdForRocket([launch(1, { rocket_id: 5 })], 5)).toBeNull();
    expect(mostUsedPadIdForRocket([], 5)).toBeNull();
  });
});

describe("nextFocusPriority", () => {
  const empty = { launch: null, pad: null, rocket: null, timeline: null };

  it("keeps the incoming order on the first pass", () => {
    expect(nextFocusPriority(null, empty, DEFAULT_FOCUS_PRIORITY)).toEqual([
      ...DEFAULT_FOCUS_PRIORITY,
    ]);
  });

  it("promotes a newly selected pad over a launch selected earlier", () => {
    // The regression this exists to prevent: selections are never cleared when
    // a different one is made, so clicking a pad while a launch is still
    // selected has to win, or pad navigation silently stops moving the camera.
    const previous = {
      ...empty,
      launch: { padId: 1, padName: "LC-39A", agencyName: "SpaceX" },
    };
    const current = {
      ...previous,
      pad: { padId: 2, padName: "SLC-40", agencyName: null },
    };

    const priority = nextFocusPriority(previous, current, [
      "launch",
      "pad",
      "rocket",
      "timeline",
    ]);
    expect(priority[0]).toBe("pad");
    expect(pickCameraIntent(current, priority, "pads")).toEqual({
      kind: "pad",
      padId: 2,
      padName: "SLC-40",
      agencyName: null,
    });
  });

  it("does not reorder when nothing changed", () => {
    const candidates = {
      ...empty,
      launch: { padId: 1, padName: "LC-39A", agencyName: null },
    };
    expect(
      nextFocusPriority(candidates, candidates, [
        "pad",
        "launch",
        "rocket",
        "timeline",
      ]),
    ).toEqual(["pad", "launch", "rocket", "timeline"]);
  });

  it("does not promote a source that just went idle", () => {
    const previous = {
      ...empty,
      pad: { padId: 2, padName: "SLC-40", agencyName: null },
    };
    const priority = nextFocusPriority(previous, empty, [
      "launch",
      "pad",
      "rocket",
      "timeline",
    ]);
    expect(priority[0]).toBe("launch");
  });
});

describe("pickCameraIntent", () => {
  it("falls back to a mode-tagged overview when nothing is selected", () => {
    const intent = pickCameraIntent(
      { launch: null, pad: null, rocket: null, timeline: null },
      DEFAULT_FOCUS_PRIORITY,
      "agencies",
    );
    expect(intent).toEqual({ kind: "overview", mode: "agencies" });
  });
});

describe("cameraIntentsEqual", () => {
  it("treats a tab switch as a new overview so the globe re-frames", () => {
    expect(
      cameraIntentsEqual(
        { kind: "overview", mode: "pads" },
        { kind: "overview", mode: "rockets" },
      ),
    ).toBe(false);
  });

  it("treats an unchanged pad focus as the same intent", () => {
    // This is what stops a timeline step that lands on the same pad from
    // issuing a second, competing flight.
    const target = {
      kind: "pad",
      padId: 1,
      padName: "LC-39A",
      agencyName: null,
    } as const;
    expect(cameraIntentsEqual(target, { ...target })).toBe(true);
  });

  it("separates the same pad reached with a different agency label", () => {
    expect(
      cameraIntentsEqual(
        { kind: "pad", padId: 1, padName: "LC-39A", agencyName: null },
        { kind: "pad", padId: 1, padName: "LC-39A", agencyName: "SpaceX" },
      ),
    ).toBe(false);
  });
});
