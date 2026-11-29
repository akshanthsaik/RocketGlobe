import { describe, it, expect } from "vitest";
import type { Launch, Pad } from "../../api/types";
import {
  EMPTY_LAUNCH_FILTERS,
  getActiveLaunches,
  getFilteredLaunches,
} from "./filters";

function launch(overrides: Partial<Launch> & { id: number }): Launch {
  return { name: `L${overrides.id}`, ...overrides };
}

const future = new Date(Date.now() + 1000 * 60 * 60 * 24).toISOString();
const past = new Date(Date.now() - 1000 * 60 * 60 * 24).toISOString();

/** Every filter off; each case overrides only the one under test. */
const noFilters = {
  searchQuery: "",
  filters: EMPTY_LAUNCH_FILTERS,
  timelineEnabled: false,
  timelineDate: null,
};

describe("getFilteredLaunches", () => {
  const pads: Pad[] = [
    {
      id: 1,
      name: "Pad A",
      latitude: 0,
      longitude: 0,
      total_launch_count: 0,
      country_code: "US",
    },
    {
      id: 2,
      name: "Pad B",
      latitude: 0,
      longitude: 0,
      total_launch_count: 0,
      country_code: "FR",
    },
  ];
  const padById = new Map(pads.map((pad) => [pad.id, pad]));
  const launches: Launch[] = [
    launch({
      id: 1,
      name: "Falcon Mission",
      pad_id: 1,
      status_abbrev: "Go",
      net: future,
    }),
    launch({
      id: 2,
      name: "Ariane Mission",
      pad_id: 2,
      status_abbrev: "TBD",
      net: future,
    }),
  ];

  it("filters by search query", () => {
    const result = getFilteredLaunches({
      ...noFilters,
      launches,
      padById,
      searchQuery: "falcon",
    });
    expect(result.map((l) => l.id)).toEqual([1]);
  });

  it("filters by country via the launch's pad", () => {
    const result = getFilteredLaunches({
      ...noFilters,
      launches,
      padById,
      filters: { ...EMPTY_LAUNCH_FILTERS, country: "FR" },
    });
    expect(result.map((l) => l.id)).toEqual([2]);
  });

  it("filters by orbit", () => {
    const orbital: Launch[] = [
      launch({ id: 1, name: "LEO run", orbit: "Low Earth Orbit" }),
      launch({ id: 2, name: "GTO run", orbit: "Geostationary Transfer Orbit" }),
      launch({ id: 3, name: "Unrecorded orbit", orbit: null }),
    ];
    const result = getFilteredLaunches({
      ...noFilters,
      launches: orbital,
      padById,
      filters: { ...EMPTY_LAUNCH_FILTERS, orbit: "Low Earth Orbit" },
    });
    expect(result.map((l) => l.id)).toEqual([1]);
  });

  it("keeps orbit independent of the tab axis", () => {
    // Orbit describes the mission, so the same value has to select across
    // scheduling states rather than only within one bucket.
    const mixed: Launch[] = [
      launch({
        id: 1,
        status_abbrev: "TBD",
        net: future,
        orbit: "Low Earth Orbit",
      }),
      launch({
        id: 2,
        status_abbrev: "Success",
        net: past,
        orbit: "Low Earth Orbit",
      }),
    ];

    for (const stage of ["upcoming", "previous"] as const) {
      const result = getActiveLaunches({
        ...noFilters,
        launches: mixed,
        padById: new Map(),
        stage,
        filters: { ...EMPTY_LAUNCH_FILTERS, orbit: "Low Earth Orbit" },
      });
      expect(result).toHaveLength(1);
    }
  });
});

describe("getActiveLaunches", () => {
  it("picks the upcoming subset then applies filters", () => {
    const launches: Launch[] = [
      launch({ id: 1, status_abbrev: "TBD", net: future }),
      launch({ id: 2, status_abbrev: "Success", net: past }),
    ];
    const result = getActiveLaunches({
      ...noFilters,
      launches,
      padById: new Map(),
      stage: "upcoming",
    });
    expect(result.map((l) => l.id)).toEqual([1]);
  });
});
