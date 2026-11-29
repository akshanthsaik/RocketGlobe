import type { StateCreator } from "zustand";
import { api } from "../api/entities";
import { fetchAllPages } from "../api/paging";
import type { Agency, Launch, Pad, Rocket } from "../api/types";
import { computeTimelineRange } from "../domain/launches/history";
import type { AppState } from "./index";

/** Page sizes, not ceilings: every collection is read until a short page. */
const STATIC_PAGE_SIZE = 1000;
const LAUNCH_PAGE_SIZE = 2000;

let inFlightFetch: Promise<void> | null = null;

const indexById = <T extends { id: number }>(items: T[]): Map<number, T> =>
  new Map(items.map((item) => [item.id, item]));

export interface DataSlice {
  launches: Launch[];
  pads: Pad[];
  agencies: Agency[];
  rockets: Rocket[];
  /** Rebuilt only by fetchAllData, alongside the arrays they index. */
  padById: Map<number, Pad>;
  agencyById: Map<number, Agency>;
  rocketById: Map<number, Rocket>;

  isLoading: boolean;
  error: string | null;
  lastRefresh: Date | null;

  /** Concurrent calls share one in-flight load. */
  fetchAllData: () => Promise<void>;
}

export const createDataSlice: StateCreator<AppState, [], [], DataSlice> = (
  set,
) => ({
  launches: [],
  pads: [],
  agencies: [],
  rockets: [],
  padById: new Map(),
  agencyById: new Map(),
  rocketById: new Map(),

  isLoading: false,
  error: null,
  lastRefresh: null,

  fetchAllData: () => {
    if (inFlightFetch) return inFlightFetch;

    inFlightFetch = (async () => {
      set({ isLoading: true, error: null });

      try {
        // Static collections first: every launch resolves against them, and
        // the globe can place markers before launch history arrives.
        const [pads, agencies, rockets] = await Promise.all([
          fetchAllPages(
            (skip, limit) => api.getPads({ skip, limit }),
            STATIC_PAGE_SIZE,
          ),
          fetchAllPages(
            (skip, limit) => api.getAgencies({ skip, limit }),
            STATIC_PAGE_SIZE,
          ),
          fetchAllPages(
            (skip, limit) => api.getRockets({ skip, limit }),
            STATIC_PAGE_SIZE,
          ),
        ]);

        set({
          pads,
          agencies,
          rockets,
          padById: indexById(pads),
          agencyById: indexById(agencies),
          rocketById: indexById(rockets),
        });

        // Loading ends with the first launch page; the rest stream in behind it.
        await fetchAllPages(
          (skip, limit) => api.getLaunches({ skip, limit }),
          LAUNCH_PAGE_SIZE,
          (soFar) => {
            set({
              launches: [...soFar],
              timelineRange: computeTimelineRange(soFar),
              isLoading: false,
            });
          },
        );

        set({ isLoading: false, lastRefresh: new Date() });
      } catch (error) {
        set({
          error: (error as Error).message || "Failed to fetch data",
          isLoading: false,
        });
      } finally {
        inFlightFetch = null;
      }
    })();

    return inFlightFetch;
  },
});
