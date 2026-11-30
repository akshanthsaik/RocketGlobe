import { describe, it, expect, vi, beforeEach } from "vitest";
import { api, type PageParams } from "../api/entities";
import {
  makeAgency,
  makeLaunch,
  makeMany,
  makePad,
  makeRocket,
} from "../test/factories";
import { resetStore, store } from "../test/store";
import { useAppStore } from "./index";

vi.mock("../api/entities", () => ({
  api: {
    getLaunches: vi.fn(),
    getPads: vi.fn(),
    getAgencies: vi.fn(),
    getRockets: vi.fn(),
  },
}));

/** A correctly behaving collection endpoint: a stable slice per page. */
const servePages =
  <T>(rows: T[]) =>
  async ({ skip, limit }: PageParams) =>
    rows.slice(skip, skip + limit);

const makeLaunches = (count: number) =>
  makeMany(count, ({ id }) =>
    makeLaunch({
      id,
      net: new Date(Date.UTC(1960 + (id % 60), 0, 1)).toISOString(),
    }),
  );

/** Serves the given collections; anything omitted is empty. */
function serve({ launches = 0, pads = 0, agencies = 0, rockets = 0 } = {}) {
  const served = makeLaunches(launches);
  vi.mocked(api.getLaunches).mockImplementation(servePages(served));
  vi.mocked(api.getPads).mockImplementation(
    servePages(makeMany(pads, makePad)),
  );
  vi.mocked(api.getAgencies).mockImplementation(
    servePages(makeMany(agencies, makeAgency)),
  );
  vi.mocked(api.getRockets).mockImplementation(
    servePages(makeMany(rockets, makeRocket)),
  );
  return served;
}

beforeEach(resetStore);

describe("fetchAllData", () => {
  it("reads every launch instead of stopping at a fixed limit", async () => {
    // Larger than one page, so a single request cannot satisfy it.
    const launches = serve({ launches: 4500, pads: 3 });

    await store().fetchAllData();

    const loaded = store().launches;
    expect(loaded).toHaveLength(launches.length);
    expect(vi.mocked(api.getLaunches).mock.calls.length).toBeGreaterThan(1);
    // No duplicates and no holes: the failure mode of paging over a
    // non-unique sort order.
    expect(new Set(loaded.map((launch) => launch.id)).size).toBe(
      launches.length,
    );
  });

  it("stops on a short page rather than requesting forever", async () => {
    serve({ launches: 10, pads: 1 });
    await store().fetchAllData();

    expect(store().launches).toHaveLength(10);
    expect(api.getLaunches).toHaveBeenCalledTimes(1);
  });

  it("handles an empty database without hanging", async () => {
    serve();
    await store().fetchAllData();

    expect(store()).toMatchObject({
      launches: [],
      timelineRange: null,
      isLoading: false,
      error: null,
    });
    expect(store().lastRefresh).toBeInstanceOf(Date);
  });

  it("renders before the whole history has arrived", async () => {
    // Progressive loading is the reason launches are paged at all: the first
    // page should clear the loading state, with the rest filling in behind it.
    const launches = serve({ launches: 4500, pads: 3 });

    const seen: { loaded: number; loading: boolean }[] = [];
    const unsubscribe = useAppStore.subscribe((state) =>
      seen.push({ loaded: state.launches.length, loading: state.isLoading }),
    );
    await store().fetchAllData();
    unsubscribe();

    expect(
      seen.some(
        (snapshot) =>
          !snapshot.loading &&
          snapshot.loaded > 0 &&
          snapshot.loaded < launches.length,
      ),
    ).toBe(true);
  });

  it("indexes the static collections by id", async () => {
    serve({ pads: 3, agencies: 2, rockets: 4 });
    await store().fetchAllData();

    const state = store();
    expect(state.padById.size).toBe(3);
    expect(state.agencyById.size).toBe(2);
    expect(state.rocketById.size).toBe(4);
    expect(state.padById.get(2)?.name).toBe("Pad 2");
    expect(state.rocketById.get(4)?.name).toBe("Rocket 4");
  });

  it("computes the timeline range from the earliest launch", async () => {
    serve({ launches: 120 });
    await store().fetchAllData();

    expect(store().timelineRange?.[0].getUTCFullYear()).toBe(1960);
  });

  it("shares one in-flight load between concurrent callers", async () => {
    serve({ pads: 1 });
    const first = store().fetchAllData();
    const second = store().fetchAllData();

    expect(second).toBe(first);
    await first;
    expect(api.getPads).toHaveBeenCalledTimes(1);

    // Once settled, the next call loads afresh.
    await store().fetchAllData();
    expect(api.getPads).toHaveBeenCalledTimes(2);
  });

  it("does not retry a request the server actually answered", async () => {
    // A 4xx is a real answer. Retrying it eight times only delays the error,
    // which is why the retry is limited to transient transport failures.
    serve();
    vi.mocked(api.getPads).mockRejectedValue(
      new Error("API Error 404: Not Found"),
    );

    await store().fetchAllData();

    expect(api.getPads).toHaveBeenCalledTimes(1);
    expect(store().error).toContain("404");
    expect(store().isLoading).toBe(false);
  });
});
