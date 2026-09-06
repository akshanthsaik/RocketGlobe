import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Agency, Launch, Pad, Rocket } from "../lib/api";

vi.mock("../lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/api")>();
  return {
    ...actual,
    api: {
      getLaunches: vi.fn(),
      getPads: vi.fn(),
      getAgencies: vi.fn(),
      getRockets: vi.fn(),
    },
  };
});

const { api } = await import("../lib/api");
const { useLaunchStore } = await import("./launchStore");

const mockApi = api as unknown as {
  getLaunches: ReturnType<typeof vi.fn>;
  getPads: ReturnType<typeof vi.fn>;
  getAgencies: ReturnType<typeof vi.fn>;
  getRockets: ReturnType<typeof vi.fn>;
};

interface PageParams {
  skip?: number;
  limit?: number;
}

/** A correctly behaving collection endpoint: a stable slice per page. */
const servePages = <T>(rows: T[]) =>
  vi.fn(async ({ skip = 0, limit = 100 }: PageParams = {}) =>
    rows.slice(skip, skip + limit),
  );

const makeLaunches = (count: number): Launch[] =>
  Array.from({ length: count }, (_, index) => ({
    id: index + 1,
    name: `Launch ${index + 1}`,
    net: new Date(Date.UTC(1960 + (index % 60), 0, 1)).toISOString(),
  }));

const makePads = (count: number): Pad[] =>
  Array.from({ length: count }, (_, index) => ({
    id: index + 1,
    name: `Pad ${index + 1}`,
    latitude: 0,
    longitude: 0,
    total_launch_count: 0,
  }));

const makeAgencies = (count: number): Agency[] =>
  Array.from({ length: count }, (_, index) => ({
    id: index + 1,
    name: `Agency ${index + 1}`,
    is_active: true,
  }));

const makeRockets = (count: number): Rocket[] =>
  Array.from({ length: count }, (_, index) => ({
    id: index + 1,
    name: `Rocket ${index + 1}`,
    is_active: true,
  }));

beforeEach(() => {
  vi.clearAllMocks();
  useLaunchStore.setState({
    launches: [],
    pads: [],
    agencies: [],
    rockets: [],
    padById: new Map(),
    agencyById: new Map(),
    rocketById: new Map(),
    isLoading: false,
    error: null,
    timelineRange: null,
  });
});

describe("fetchAllData paging", () => {
  it("reads every launch instead of stopping at a fixed limit", async () => {
    // The whole point of the rework: launches were fetched with a hard-coded
    // `limit: 10000`, which is a silent cap rather than a page size. This
    // dataset is deliberately larger than one page, so a single request cannot
    // satisfy it.
    const launches = makeLaunches(4500);
    mockApi.getLaunches.mockImplementation(servePages(launches));
    mockApi.getPads.mockImplementation(servePages(makePads(3)));
    mockApi.getAgencies.mockImplementation(servePages(makeAgencies(3)));
    mockApi.getRockets.mockImplementation(servePages(makeRockets(3)));

    await useLaunchStore.getState().fetchAllData();

    const loaded = useLaunchStore.getState().launches;
    expect(loaded).toHaveLength(launches.length);
    expect(mockApi.getLaunches.mock.calls.length).toBeGreaterThan(1);

    // No duplicates and no holes — the failure mode of paging over a
    // non-unique sort order.
    expect(new Set(loaded.map((launch) => launch.id)).size).toBe(
      launches.length,
    );
  });

  it("stops on a short page rather than requesting forever", async () => {
    mockApi.getLaunches.mockImplementation(servePages(makeLaunches(10)));
    mockApi.getPads.mockImplementation(servePages(makePads(1)));
    mockApi.getAgencies.mockImplementation(servePages(makeAgencies(1)));
    mockApi.getRockets.mockImplementation(servePages(makeRockets(1)));

    await useLaunchStore.getState().fetchAllData();

    expect(useLaunchStore.getState().launches).toHaveLength(10);
    expect(mockApi.getLaunches).toHaveBeenCalledTimes(1);
  });

  it("handles an empty database without hanging", async () => {
    mockApi.getLaunches.mockImplementation(servePages([]));
    mockApi.getPads.mockImplementation(servePages([]));
    mockApi.getAgencies.mockImplementation(servePages([]));
    mockApi.getRockets.mockImplementation(servePages([]));

    await useLaunchStore.getState().fetchAllData();

    const state = useLaunchStore.getState();
    expect(state.launches).toEqual([]);
    expect(state.timelineRange).toBeNull();
    expect(state.isLoading).toBe(false);
    expect(state.error).toBeNull();
  });

  it("renders before the whole history has arrived", async () => {
    // Progressive loading is the reason launches are paged at all: the first
    // page should clear the loading state, with the rest filling in behind it.
    const launches = makeLaunches(4500);
    mockApi.getLaunches.mockImplementation(servePages(launches));
    mockApi.getPads.mockImplementation(servePages(makePads(3)));
    mockApi.getAgencies.mockImplementation(servePages(makeAgencies(3)));
    mockApi.getRockets.mockImplementation(servePages(makeRockets(3)));

    const seen: { loaded: number; loading: boolean }[] = [];
    const unsubscribe = useLaunchStore.subscribe((state) =>
      seen.push({ loaded: state.launches.length, loading: state.isLoading }),
    );
    await useLaunchStore.getState().fetchAllData();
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
    mockApi.getLaunches.mockImplementation(servePages([]));
    mockApi.getPads.mockImplementation(servePages(makePads(3)));
    mockApi.getAgencies.mockImplementation(servePages(makeAgencies(2)));
    mockApi.getRockets.mockImplementation(servePages(makeRockets(4)));

    await useLaunchStore.getState().fetchAllData();

    const state = useLaunchStore.getState();
    expect(state.padById.size).toBe(3);
    expect(state.agencyById.size).toBe(2);
    expect(state.rocketById.size).toBe(4);
    expect(state.padById.get(2)?.name).toBe("Pad 2");
    expect(state.rocketById.get(4)?.name).toBe("Rocket 4");
  });

  it("computes the timeline range from the earliest launch", async () => {
    mockApi.getLaunches.mockImplementation(servePages(makeLaunches(120)));
    mockApi.getPads.mockImplementation(servePages([]));
    mockApi.getAgencies.mockImplementation(servePages([]));
    mockApi.getRockets.mockImplementation(servePages([]));

    await useLaunchStore.getState().fetchAllData();

    const range = useLaunchStore.getState().timelineRange;
    expect(range).not.toBeNull();
    expect(range![0].getUTCFullYear()).toBe(1960);
  });

  it("does not retry a request the server actually answered", async () => {
    // A 4xx is a real answer. Retrying it eight times only delays the error,
    // which is why the retry is limited to transient transport failures.
    mockApi.getPads.mockRejectedValue(new Error("API Error 404: Not Found"));
    mockApi.getAgencies.mockImplementation(servePages([]));
    mockApi.getRockets.mockImplementation(servePages([]));
    mockApi.getLaunches.mockImplementation(servePages([]));

    await useLaunchStore.getState().fetchAllData();

    expect(mockApi.getPads).toHaveBeenCalledTimes(1);
    expect(useLaunchStore.getState().error).toContain("404");
    expect(useLaunchStore.getState().isLoading).toBe(false);
  });
});
