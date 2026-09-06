// src/store/launchStore.ts
import { create } from "zustand";
import {
  api,
  Launch as APILaunch,
  Pad as APIPad,
  Agency as APIAgency,
  Rocket as APIRocket,
  LAUNCH_STATUS,
} from "../lib/api";

let inFlightFetchAllData: Promise<void> | null = null;
let playTimelineTimeoutId: ReturnType<typeof setTimeout> | null = null;

export type Launch = APILaunch;
export type Pad = APIPad;
export type Agency = APIAgency;
export type Rocket = APIRocket;

export type GlobeMode = "launches" | "pads" | "rockets" | "agencies";
type ViewType =
  | "launch-list"
  | "launch-detail"
  | "pad-detail"
  | "rocket-detail"
  | "agency-detail";
export type LaunchTab = "upcoming" | "decided" | "previous";

/**
 * Lead time until a launch flies. Buckets are cumulative — "Next 30 days"
 * includes the next 7 — which is how people read a horizon.
 *
 * A launch whose date has already slipped past but whose status still says it
 * is coming lands in the nearest bucket rather than falling out of all of
 * them: an overdue launch is imminent, not absent.
 */
export type ScheduleWindow = "7d" | "30d" | "90d" | "beyond" | "undated";

export const SCHEDULE_WINDOWS: { value: ScheduleWindow; label: string }[] = [
  { value: "7d", label: "Next 7 days" },
  { value: "30d", label: "Next 30 days" },
  { value: "90d", label: "Next 90 days" },
  { value: "beyond", label: "Beyond 90 days" },
  { value: "undated", label: "No date set" },
];

const DAY_MS = 1000 * 60 * 60 * 24;

/**
 * Page sizes for the initial load. The static collections cap out at 1,000
 * server-side, launches at 10,000; both are page sizes here rather than
 * ceilings, so neither is a limit the dataset can outgrow.
 */
const STATIC_PAGE_SIZE = 1000;
const LAUNCH_PAGE_SIZE = 2000;
const MAX_FETCH_ATTEMPTS = 8;
const RETRY_DELAY_MS = 1000;

/**
 * Transient failures worth retrying. The backend is a locally spawned process
 * and the window can be up before it is listening, which is what the retry is
 * for. An HTTP 4xx is deliberately not retried: it is a real answer, and
 * retrying it eight times only delays showing the user the error.
 */
const isRetriableFetchError = (error: unknown): boolean => {
  const message = (error as Error)?.message?.toLowerCase() || "";
  return (
    message.includes("failed to fetch") ||
    message.includes("networkerror") ||
    message.includes("econnrefused") ||
    message.includes("api error 502") ||
    message.includes("api error 503")
  );
};

const withRetry = async <T>(operation: () => Promise<T>): Promise<T> => {
  let lastError: unknown = null;

  for (let attempt = 1; attempt <= MAX_FETCH_ATTEMPTS; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (!isRetriableFetchError(error) || attempt === MAX_FETCH_ATTEMPTS) {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    }
  }

  throw lastError;
};

/**
 * Read a collection endpoint to exhaustion, reporting progress per page.
 *
 * Each list was previously fetched in one request with a hard-coded `limit`
 * (10,000 for launches). That is not a page size, it is a silent cap: on
 * reaching it the app would start dropping rows with no error anywhere, and
 * the shipped seed snapshot already holds close to 8,000 launches. Paging
 * until a short page arrives has no ceiling to grow into.
 *
 * This is only safe because every collection endpoint sorts by a total
 * ordering — see the ORDER BY comments in `backend/app/api/` — since
 * OFFSET/LIMIT over a non-unique sort can repeat one row across pages and skip
 * another.
 */
const fetchAllPages = async <T>(
  fetchPage: (skip: number, limit: number) => Promise<T[]>,
  pageSize: number,
  onPage?: (soFar: T[]) => void,
): Promise<T[]> => {
  const all: T[] = [];

  for (let skip = 0; ; skip += pageSize) {
    const page = await withRetry(() => fetchPage(skip, pageSize));
    if (page.length > 0) {
      all.push(...page);
      onPage?.(all);
    }
    if (page.length < pageSize) break;
  }

  return all;
};

const indexById = <T extends { id: number }>(items: T[]): Map<number, T> =>
  new Map(items.map((item) => [item.id, item]));

/**
 * The span the timeline scrubs: earliest launch to now.
 *
 * Only the minimum is needed, so this is one pass rather than the full sort it
 * replaces — which mattered once launches arrive in pages, since the sort ran
 * again for every page.
 */
const computeTimelineRange = (launches: Launch[]): [Date, Date] | null => {
  let earliest = Number.POSITIVE_INFINITY;

  for (const launch of launches) {
    if (!launch.net) continue;
    const time = new Date(launch.net).getTime();
    if (Number.isNaN(time)) continue;
    if (time < earliest) earliest = time;
  }

  return Number.isFinite(earliest) ? [new Date(earliest), new Date()] : null;
};

export const matchesScheduleWindow = (
  launch: Launch,
  window: ScheduleWindow,
  now: number = Date.now(),
): boolean => {
  // Resolve "has no usable date" once, before narrowing on the window — a
  // missing date and an unparseable one are the same thing to the reader, and
  // both have to land in `undated` rather than falling out of every bucket.
  const net = launch.net ? new Date(launch.net).getTime() : Number.NaN;
  if (Number.isNaN(net)) return window === "undated";
  if (window === "undated") return false;

  if (window === "beyond") return net > now + 90 * DAY_MS;

  const days = window === "7d" ? 7 : window === "30d" ? 30 : 90;
  return net <= now + days * DAY_MS;
};

// Discriminated on `type` so narrowing view.type (e.g. `view.type ===
// "rocket-detail"`) also narrows view.data's type, instead of it staying the
// full Launch | Pad | Rocket | Agency union everywhere.
export type View =
  | { type: "launch-list" }
  | { type: "launch-detail"; data?: Launch }
  | { type: "pad-detail"; data?: Pad }
  | { type: "rocket-detail"; data?: Rocket }
  | { type: "agency-detail"; data?: Agency };

interface LaunchStoreState {
  // Data
  launches: Launch[];
  pads: Pad[];
  agencies: Agency[];
  rockets: Rocket[];

  /**
   * Id indexes over the three static collections, built once per load rather
   * than per component.
   *
   * Every launch row in the sidebar resolves its pad, rocket and agency by id,
   * and those lookups were `Array.prototype.find` calls made inside the render
   * loop — a linear scan over 532 rockets and 350 agencies for each of the
   * hundreds of rows on screen, repeated on every render. The arrays only ever
   * change in `fetchAllData`, which is also the only place these are rebuilt,
   * so the two cannot drift apart.
   */
  padById: Map<number, Pad>;
  agencyById: Map<number, Agency>;
  rocketById: Map<number, Rocket>;

  // UI State
  globeMode: GlobeMode;
  sidebarViewStack: View[];
  sidebarOpen: boolean;
  launchTab: LaunchTab;
  timelineEnabled: boolean;

  // Selection
  selectedLaunch: Launch | null;
  selectedPad: Pad | null;
  selectedAgency: Agency | null;
  selectedRocket: Rocket | null;

  // Timeline (launches mode only)
  timelineDate: Date | null;
  isTimelinePlaying: boolean;
  timelineSpeed: 1 | 2;
  timelineRange: [Date, Date] | null;

  // Filters
  searchQuery: string;
  padSearchQuery: string;
  rocketSearchQuery: string;
  agencySearchQuery: string;
  statusFilter: string | null;
  agencyFilter: number | null;
  rocketFilter: number | null;
  countryFilter: string | null;
  orbitFilter: string | null;
  scheduleFilter: ScheduleWindow | null;

  // Loading
  isLoading: boolean;
  error: string | null;
  lastRefresh: Date | null;

  // Actions
  fetchAllData: () => Promise<void>;

  // Globe mode
  setGlobeMode: (mode: GlobeMode) => void;

  // View
  pushSidebarView: (view: View) => void;
  popSidebarView: () => void;
  resetSidebarView: () => void;
  toggleSidebar: () => void;
  setLaunchTab: (tab: LaunchTab) => void;

  // Selection. Pads, rockets and agencies are selected through the
  // `navigateTo*` actions below, not through a `select*` counterpart to this
  // one — see the note there.
  selectLaunch: (launch: Launch | null) => void;

  // Timeline
  setTimelineDate: (date: Date | null) => void;
  playTimeline: () => void;
  pauseTimeline: () => void;
  resetTimeline: () => void;
  setTimelineSpeed: (speed: 1 | 2) => void;
  nextLaunch: () => void;
  prevLaunch: () => void;
  setTimelineEnabled: (enabled: boolean) => void;

  // Filters
  setSearchQuery: (query: string) => void;
  setPadSearchQuery: (query: string) => void;
  setRocketSearchQuery: (query: string) => void;
  setAgencySearchQuery: (query: string) => void;
  setStatusFilter: (status: string | null) => void;
  setAgencyFilter: (agencyId: number | null) => void;
  setRocketFilter: (rocketId: number | null) => void;
  setCountryFilter: (country: string | null) => void;
  setOrbitFilter: (orbit: string | null) => void;
  setScheduleFilter: (window: ScheduleWindow | null) => void;
  clearFilters: () => void;

  // Navigation actions
  navigateToPad: (padId: number) => void;
  navigateToRocket: (rocketId: number) => void;
  navigateToAgency: (agencyId: number) => void;

  // Globe-click focus: shows the pad/agency inset overlay (selectedPad/
  // selectedAgency) without pushing a sidebar breadcrumb - a glance at a
  // marker isn't the same as deliberately drilling into the sidebar.
  focusPad: (padId: number) => void;
  focusAgency: (agencyId: number) => void;
}

// Helpers - Fixed to be more lenient and accurate
export const isUpcomingLaunch = (launch: Launch): boolean => {
  if (!launch.net) return false;

  // Decided takes precedence - a future "Go"/"Go for Launch" launch shows in
  // the Decided tab only, not double-counted as Upcoming too.
  if (launch.status && LAUNCH_STATUS.DECIDED.includes(launch.status)) {
    return false;
  }

  const launchDate = new Date(launch.net);
  const now = new Date();

  // If launch date is in the future, it's upcoming
  if (launchDate > now) {
    // Check if status explicitly marks it as not upcoming
    if (launch.status && LAUNCH_STATUS.PREVIOUS.includes(launch.status)) {
      return false;
    }
    return true;
  }

  // If date is past but status says upcoming, trust the status
  if (launch.status && LAUNCH_STATUS.UPCOMING.includes(launch.status)) {
    return true;
  }

  return false;
};

export const isDecidedLaunch = (launch: Launch): boolean => {
  if (!launch.status) return false;
  return LAUNCH_STATUS.DECIDED.includes(launch.status);
};

export const isPreviousLaunch = (launch: Launch): boolean => {
  if (!launch.net) {
    // If no date but has a previous status, it's previous
    if (launch.status && LAUNCH_STATUS.PREVIOUS.includes(launch.status)) {
      return true;
    }
    return false;
  }

  const launchDate = new Date(launch.net);
  const now = new Date();

  // If date is in the past, it's previous (unless status says otherwise)
  if (launchDate <= now) {
    // Unless status explicitly says it's upcoming
    if (launch.status && LAUNCH_STATUS.UPCOMING.includes(launch.status)) {
      return false;
    }
    return true;
  }

  // If status says previous, trust it
  if (launch.status && LAUNCH_STATUS.PREVIOUS.includes(launch.status)) {
    return true;
  }

  return false;
};

/**
 * Per-tab totals, computed in one pass. These are *unfiltered* counts — they
 * describe the whole dataset, so the tab strip keeps telling you how much is
 * in each bucket even while a filter narrows the visible list.
 *
 * Shared by the tab strip and the header so the two can never disagree.
 */
interface LaunchTabCounts {
  upcoming: number;
  decided: number;
  previous: number;
}

export const getLaunchTabCounts = (launches: Launch[]): LaunchTabCounts => {
  let upcoming = 0;
  let decided = 0;
  let previous = 0;

  // Independent tests, not a chain: the three predicates deliberately overlap
  // (a past-dated "Go" launch is both Decided and Previous) and each tab lists
  // its bucket independently. Counting with else-if would under-report a tab
  // relative to the list it heads.
  for (const launch of launches) {
    if (isUpcomingLaunch(launch)) upcoming += 1;
    if (isDecidedLaunch(launch)) decided += 1;
    if (isPreviousLaunch(launch)) previous += 1;
  }

  return { upcoming, decided, previous };
};

export const getUpcomingLaunches = (launches: Launch[]): Launch[] =>
  launches
    .filter(isUpcomingLaunch)
    .sort(
      (a, b) => new Date(a.net || 0).getTime() - new Date(b.net || 0).getTime(),
    );

export const getDecidedLaunches = (launches: Launch[]): Launch[] =>
  launches
    .filter(isDecidedLaunch)
    .sort(
      (a, b) => new Date(a.net || 0).getTime() - new Date(b.net || 0).getTime(),
    );

export const getPreviousLaunches = (launches: Launch[]): Launch[] =>
  launches
    .filter(isPreviousLaunch)
    .sort(
      (a, b) => new Date(b.net || 0).getTime() - new Date(a.net || 0).getTime(),
    );

// Narrow parameter types (rather than the full 40+-field LaunchStoreState) so
// callers that only have a handful of these fields - e.g. Globe.tsx's own
// useMemo of individual store selectors - don't need to fake the rest via a
// type-unsafe cast just to call these.
interface FilterableLaunchState {
  launches: Launch[];
  pads: Pad[];
  searchQuery: string;
  statusFilter: string | null;
  agencyFilter: number | null;
  rocketFilter: number | null;
  countryFilter: string | null;
  orbitFilter: string | null;
  scheduleFilter: ScheduleWindow | null;
  timelineEnabled: boolean;
  timelineDate: Date | null;
}

interface ActiveLaunchState extends FilterableLaunchState {
  launchTab: LaunchTab;
}

// Filtered launches (used by getActiveLaunches)
export const getFilteredLaunches = (state: FilterableLaunchState): Launch[] => {
  let filtered = [...state.launches];
  if (state.searchQuery) {
    const query = state.searchQuery.toLowerCase();
    filtered = filtered.filter(
      (l) =>
        l.name.toLowerCase().includes(query) ||
        l.mission_name?.toLowerCase().includes(query),
    );
  }

  if (state.statusFilter) {
    filtered = filtered.filter((l) => l.status === state.statusFilter);
  }

  if (state.agencyFilter) {
    filtered = filtered.filter((l) => l.agency_id === state.agencyFilter);
  }

  if (state.rocketFilter) {
    filtered = filtered.filter((l) => l.rocket_id === state.rocketFilter);
  }

  if (state.orbitFilter) {
    filtered = filtered.filter((l) => l.orbit === state.orbitFilter);
  }

  if (state.scheduleFilter) {
    const window = state.scheduleFilter;
    filtered = filtered.filter((l) => matchesScheduleWindow(l, window));
  }

  if (state.countryFilter) {
    const padCountryById = new Map<number, string | null | undefined>();
    for (const pad of state.pads) {
      padCountryById.set(pad.id, pad.country_code);
    }
    filtered = filtered.filter(
      (l) =>
        l.pad_id != null &&
        padCountryById.get(l.pad_id) === state.countryFilter,
    );
  }

  if (state.timelineEnabled && state.timelineDate) {
    filtered = filtered.filter(
      (l) => l.net && new Date(l.net) <= state.timelineDate!,
    );
  }

  return filtered.sort(
    (a, b) => new Date(b.net || 0).getTime() - new Date(a.net || 0).getTime(),
  );
};

export const getActiveLaunches = (state: ActiveLaunchState): Launch[] => {
  let launches: Launch[];

  if (state.launchTab === "upcoming") {
    launches = getUpcomingLaunches(state.launches);
  } else if (state.launchTab === "decided") {
    launches = getDecidedLaunches(state.launches);
  } else {
    launches = getPreviousLaunches(state.launches);
  }

  const tmpState: ActiveLaunchState = { ...state, launches };
  return getFilteredLaunches(tmpState);
};

// Pads use `useEntityLaunches` instead; these two remain because Globe.tsx
// needs the raw lists to decide which pads a selected rocket or agency flies
// from, outside of React's render cycle.
export const getLaunchesForRocket = (launches: Launch[], rocketId: number) =>
  launches
    .filter((l) => l.rocket_id === rocketId)
    .sort(
      (a, b) => new Date(b.net || 0).getTime() - new Date(a.net || 0).getTime(),
    );

export const getLaunchesForAgency = (launches: Launch[], agencyId: number) =>
  launches
    .filter((l) => l.agency_id === agencyId)
    .sort(
      (a, b) => new Date(b.net || 0).getTime() - new Date(a.net || 0).getTime(),
    );

/** Root view for a mode. Internal to the store — switching modes resets the
 *  sidebar stack to this, and nothing outside needs to ask. */
const firstViewForMode = (globeMode: GlobeMode): ViewType => {
  if (globeMode === "pads") return "pad-detail";
  if (globeMode === "rockets") return "rocket-detail";
  if (globeMode === "agencies") return "agency-detail";
  return "launch-list";
};

export interface YearBucket {
  year: number;
  count: number;
}

/**
 * Launches per calendar year, with empty years filled in.
 *
 * The gaps matter: an axis that skips quiet years would compress the 1960s
 * into the same width as the 2020s and hide the shape of the thing — the
 * space race, the post-Shuttle lull, the current commercial climb.
 */
export const getLaunchYearHistogram = (launches: Launch[]): YearBucket[] => {
  const counts = new Map<number, number>();

  for (const launch of launches) {
    if (!launch.net) continue;
    const year = new Date(launch.net).getFullYear();
    if (!Number.isFinite(year)) continue;
    counts.set(year, (counts.get(year) ?? 0) + 1);
  }

  if (counts.size === 0) return [];

  const years = [...counts.keys()];
  const first = Math.min(...years);
  const last = Math.max(...years);

  const buckets: YearBucket[] = [];
  for (let year = first; year <= last; year += 1) {
    buckets.push({ year, count: counts.get(year) ?? 0 });
  }
  return buckets;
};

/** Tallest year in a set of buckets, or 0 for an empty set. */
export const peakLaunchYearCount = (buckets: YearBucket[]): number =>
  buckets.reduce((max, bucket) => Math.max(max, bucket.count), 0);

export const getTimelineLaunches = (launches: Launch[]): Launch[] =>
  launches
    .filter((l) => l.net)
    .sort((a, b) => new Date(a.net!).getTime() - new Date(b.net!).getTime());

export const getTimelineLaunchesForGlobe = (
  state: ActiveLaunchState,
): Launch[] => {
  let launches = getActiveLaunches(state);

  if (state.timelineEnabled && state.timelineDate) {
    launches = launches.filter(
      (l) => l.net && new Date(l.net) <= state.timelineDate!,
    );
  }

  return launches.sort(
    (a, b) => new Date(a.net || 0).getTime() - new Date(b.net || 0).getTime(),
  );
};

export const useLaunchStore = create<LaunchStoreState>((set, get) => ({
  launches: [],
  pads: [],
  agencies: [],
  rockets: [],
  padById: new Map(),
  agencyById: new Map(),
  rocketById: new Map(),
  globeMode: "launches",
  sidebarViewStack: [{ type: "launch-list" }],
  sidebarOpen: true,
  launchTab: "upcoming",
  timelineEnabled: false,

  selectedLaunch: null,
  selectedPad: null,
  selectedAgency: null,
  selectedRocket: null,

  timelineDate: null,
  isTimelinePlaying: false,
  timelineSpeed: 1,
  timelineRange: null,

  searchQuery: "",
  padSearchQuery: "",
  rocketSearchQuery: "",
  agencySearchQuery: "",
  statusFilter: null,
  agencyFilter: null,
  rocketFilter: null,
  countryFilter: null,
  orbitFilter: null,
  scheduleFilter: null,

  isLoading: false,
  error: null,
  lastRefresh: null,

  fetchAllData: async () => {
    if (inFlightFetchAllData) {
      return inFlightFetchAllData;
    }

    inFlightFetchAllData = (async () => {
      set({ isLoading: true, error: null });

      try {
        // Pads, agencies and rockets come first: about 1,100 rows between
        // them, and every launch resolves its foreign keys against them, so
        // the globe has its markers before the launch history starts arriving.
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

        // Launches then stream in. The first page is already enough for a
        // usable globe and list, so loading ends there and the remainder fills
        // in behind it, rather than holding the entire UI on one ~8,000-row
        // response that has to parse before anything can render.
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
        inFlightFetchAllData = null;
      }
    })();

    return inFlightFetchAllData;
  },

  // Timeline auto-play only has a globe to fly around and a launch list to
  // scrub in "launches" mode - navigating to Pads/Rockets/Agencies leaves
  // playTimeline()'s setTimeout loop running in the background otherwise
  // (it isn't tied to the Timeline component's mount state), which keeps
  // yanking the camera via Globe.tsx's selectedLaunch-follow effect. Stop
  // playback and turn the timeline off, mirroring setLaunchTab's handling
  // of the same "no longer a valid context" case for the Launches sub-tabs.
  setGlobeMode: (mode) => {
    if (mode !== "launches") {
      get().pauseTimeline();
      if (get().timelineEnabled) {
        set({ timelineEnabled: false });
      }
    }
    set({ globeMode: mode });
    get().resetSidebarView();
  },

  pushSidebarView: (view) => {
    const stack = get().sidebarViewStack;
    set({ sidebarViewStack: [...stack, view] });
  },

  popSidebarView: () => {
    const state = get();
    const stack = state.sidebarViewStack;

    if (stack.length > 1) {
      // Pop the current view
      const newStack = stack.slice(0, -1);
      const previousView = newStack[newStack.length - 1];

      // Clear selections if going back to list view
      if (
        previousView.type === "launch-list" ||
        (previousView.type === "pad-detail" &&
          state.globeMode === "pads" &&
          !state.selectedPad) ||
        (previousView.type === "rocket-detail" &&
          state.globeMode === "rockets" &&
          !state.selectedRocket) ||
        (previousView.type === "agency-detail" &&
          state.globeMode === "agencies" &&
          !state.selectedAgency)
      ) {
        set({
          sidebarViewStack: newStack,
          selectedLaunch: null,
          selectedPad:
            previousView.type === "pad-detail" ? state.selectedPad : null,
          selectedRocket:
            previousView.type === "rocket-detail" ? state.selectedRocket : null,
          selectedAgency:
            previousView.type === "agency-detail" ? state.selectedAgency : null,
        });
      } else {
        set({ sidebarViewStack: newStack });
      }
    } else {
      // Reset to default view for current mode
      set({
        sidebarViewStack: [{ type: firstViewForMode(state.globeMode) }],
        selectedLaunch: null,
        selectedPad: null,
        selectedAgency: null,
        selectedRocket: null,
      });
    }
  },

  resetSidebarView: () => {
    const globeMode = get().globeMode;

    set({
      sidebarViewStack: [{ type: firstViewForMode(globeMode) }],
      selectedLaunch: null,
      selectedPad: null,
      selectedAgency: null,
      selectedRocket: null,
    });
  },

  toggleSidebar: () => set({ sidebarOpen: !get().sidebarOpen }),
  // The timeline only ever scrubs from the earliest launch up to today
  // (timelineRange's upper bound) - it can never reach a launch on the
  // Upcoming or Decided tabs, since those are defined as being after today.
  // Enabling it while on either tab intersects to an empty list that stays
  // empty no matter where you scrub, so it forces Previous, the one tab the
  // timeline can actually produce results against. Switching away from
  // Previous while playing would recreate the same empty state, so that
  // disables the timeline instead of leaving it silently stuck.
  setTimelineEnabled: (enabled) =>
    set({
      timelineEnabled: enabled,
      ...(enabled ? { launchTab: "previous" } : {}),
    }),
  setLaunchTab: (tab) =>
    set({
      launchTab: tab,
      timelineEnabled: tab === "previous" ? get().timelineEnabled : false,
    }),

  selectLaunch: (launch) => {
    set({
      selectedLaunch: launch,
      sidebarOpen: launch ? true : get().sidebarOpen,
    });
    if (launch) {
      get().pushSidebarView({ type: "launch-detail", data: launch });
    }
  },

  setTimelineDate: (date) => set({ timelineDate: date }),

  playTimeline: () => {
    const state = get();
    if (!state.timelineDate && state.timelineRange) {
      set({ timelineDate: state.timelineRange[0] });
    }
    set({ isTimelinePlaying: true });

    // Start step-based auto-play
    const playNext = () => {
      const currentState = get();
      if (!currentState.isTimelinePlaying) return;

      const launches = getTimelineLaunches(currentState.launches);
      if (launches.length === 0) {
        set({ isTimelinePlaying: false });
        return;
      }

      const currentDate = currentState.timelineDate;
      if (!currentDate) {
        set({ isTimelinePlaying: false });
        return;
      }

      // Find next launch after current date
      const nextLaunch = launches.find(
        (l) => l.net && new Date(l.net) > currentDate,
      );

      if (nextLaunch?.net) {
        set({
          timelineDate: new Date(nextLaunch.net),
          selectedLaunch: nextLaunch, // Auto-select during playback
        });
        // Schedule next step based on speed (slower = more delay)
        const delay = 4000 / currentState.timelineSpeed; // 4 seconds at 1x, slower overall
        playTimelineTimeoutId = setTimeout(playNext, delay);
      } else {
        // Reached end
        set({ isTimelinePlaying: false });
      }
    };

    // Start playing after a short delay
    playTimelineTimeoutId = setTimeout(playNext, 500);
  },

  pauseTimeline: () => {
    if (playTimelineTimeoutId !== null) {
      clearTimeout(playTimelineTimeoutId);
      playTimelineTimeoutId = null;
    }
    set({ isTimelinePlaying: false });
  },

  resetTimeline: () => {
    if (playTimelineTimeoutId !== null) {
      clearTimeout(playTimelineTimeoutId);
      playTimelineTimeoutId = null;
    }
    const range = get().timelineRange;
    set({
      timelineDate: range ? range[0] : null,
      isTimelinePlaying: false,
    });
  },

  setTimelineSpeed: (speed) => set({ timelineSpeed: speed }),

  nextLaunch: () => {
    const state = get();
    const launches = getTimelineLaunches(state.launches);
    if (!state.timelineDate || launches.length === 0) return;

    const nextLaunch = launches.find(
      (l) => l.net && new Date(l.net) > state.timelineDate!,
    );
    if (nextLaunch?.net) {
      set({ timelineDate: new Date(nextLaunch.net) });
      // Auto-select the launch when stepping
      set({ selectedLaunch: nextLaunch });
    }
  },

  prevLaunch: () => {
    const state = get();
    const launches = getTimelineLaunches(state.launches);
    if (!state.timelineDate || launches.length === 0) return;

    const prevLaunches = launches.filter(
      (l) => l.net && new Date(l.net) < state.timelineDate!,
    );

    if (prevLaunches.length > 0) {
      const prevLaunch = prevLaunches[prevLaunches.length - 1];
      if (prevLaunch.net) {
        set({ timelineDate: new Date(prevLaunch.net) });
        // Auto-select the launch when stepping
        set({ selectedLaunch: prevLaunch });
      }
    }
  },

  setSearchQuery: (query) => set({ searchQuery: query }),
  setPadSearchQuery: (query) => set({ padSearchQuery: query }),
  setRocketSearchQuery: (query) => set({ rocketSearchQuery: query }),
  setAgencySearchQuery: (query) => set({ agencySearchQuery: query }),
  setStatusFilter: (status) => set({ statusFilter: status }),
  setAgencyFilter: (agencyId) => set({ agencyFilter: agencyId }),
  setRocketFilter: (rocketId) => set({ rocketFilter: rocketId }),
  setCountryFilter: (country) => set({ countryFilter: country }),
  setOrbitFilter: (orbit) => set({ orbitFilter: orbit }),
  setScheduleFilter: (window) => set({ scheduleFilter: window }),

  clearFilters: () =>
    set({
      searchQuery: "",
      padSearchQuery: "",
      rocketSearchQuery: "",
      agencySearchQuery: "",
      statusFilter: null,
      agencyFilter: null,
      rocketFilter: null,
      countryFilter: null,
      orbitFilter: null,
      scheduleFilter: null,
      timelineDate: null,
    }),

  /**
   * Selecting a pad, rocket or agency goes through these, and only these.
   *
   * There were once `selectPad`/`selectRocket`/`selectAgency` counterparts to
   * `selectLaunch` that additionally switched globe mode. They were unreachable
   * — nothing ever called them — and they could not have worked if they had
   * been: `setGlobeMode` calls `resetSidebarView`, which clears every selection,
   * so each one wiped the selection it had just set one line earlier and left
   * the sidebar rendering the list it was trying to navigate away from.
   *
   * Selecting an entity deliberately does not change globe mode. Navigating to
   * a rocket from a launch's detail view should not tear the globe out of
   * launches mode, and `Globe.tsx`'s camera controller already gates the rocket
   * and timeline focus on their own modes.
   */
  navigateToPad: (padId) => {
    const pad = get().pads.find((p) => p.id === padId);
    if (pad) {
      set({ selectedPad: pad, sidebarOpen: true });
      get().pushSidebarView({ type: "pad-detail", data: pad });
    }
  },

  navigateToRocket: (rocketId) => {
    const rocket = get().rockets.find((r) => r.id === rocketId);
    if (rocket) {
      set({ selectedRocket: rocket, sidebarOpen: true });
      get().pushSidebarView({ type: "rocket-detail", data: rocket });
    }
  },

  navigateToAgency: (agencyId) => {
    const agency = get().agencies.find((a) => a.id === agencyId);
    if (agency) {
      set({ selectedAgency: agency, sidebarOpen: true });
      get().pushSidebarView({ type: "agency-detail", data: agency });
    }
  },

  focusPad: (padId) => {
    const pad = get().pads.find((p) => p.id === padId);
    if (pad) set({ selectedPad: pad });
  },

  focusAgency: (agencyId) => {
    const agency = get().agencies.find((a) => a.id === agencyId);
    if (agency) set({ selectedAgency: agency });
  },
}));
