import { describe, expect, it } from "vitest";
import {
  daysFromNow,
  makeAgency,
  makeLaunch,
  makePad,
  makeRocket,
} from "../../test/factories";
import type { SearchContext } from "../registry";
import { launchSearchFields } from "./search";

const pad = makePad({ id: 1, name: "LC-39A" });
const rocket = makeRocket({
  id: 2,
  name: "Falcon 9",
  full_name: "Falcon 9 Block 5",
});
const agency = makeAgency({ id: 3, name: "SpaceX", abbrev: "SpX" });
const nowMs = Date.parse("2026-12-02T12:00:00Z");
const context: SearchContext = {
  padById: new Map([[pad.id, pad]]),
  rocketById: new Map([[rocket.id, rocket]]),
  agencyById: new Map([[agency.id, agency]]),
  nowMs,
};

describe("launchSearchFields", () => {
  it("titles by mission and finds the launch through its related names", () => {
    const launch = makeLaunch({
      name: "Falcon 9 Block 5 | Starlink Group 12-3",
      net: "2026-12-14T10:00:00Z",
      pad_id: pad.id,
      rocket_id: rocket.id,
      agency_id: agency.id,
      orbit: "Low Earth Orbit",
    });

    expect(launchSearchFields(launch, context)).toMatchObject({
      title: "Starlink Group 12-3",
      subtitle: "Falcon 9 Block 5 · LC-39A · Dec 14, 2026",
      terms: [
        "Falcon 9 Block 5 | Starlink Group 12-3",
        "Falcon 9 Block 5",
        "Falcon 9 Block 5",
        "Falcon 9",
        "LC-39A",
        "SpaceX",
        "SpX",
        "Low Earth Orbit",
      ],
    });
  });

  it("ranks upcoming launches soonest first, above past launches most recent first", () => {
    const rank = (days: number) =>
      launchSearchFields(makeLaunch({ net: daysFromNow(days, nowMs) }), context)
        .rank ?? 0;

    expect(rank(1)).toBeGreaterThan(rank(30));
    expect(rank(30)).toBeGreaterThan(rank(-1));
    expect(rank(-1)).toBeGreaterThan(rank(-365));
  });
});
