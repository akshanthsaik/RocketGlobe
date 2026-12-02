import type { Agency, Launch, Pad, Rocket } from "../../api/types";
import { getCountryLabel } from "../geo/countries";
import {
  matchesScheduleWindow,
  SCHEDULE_WINDOWS,
  type ScheduleWindow,
} from "./schedule";
import { byNetAsc, byNetDesc } from "./sort";
import { launchesInStage, type LaunchStage } from "./stages";

export interface LaunchFilters {
  country: string | null;
  pad: number | null;
  agency: number | null;
  rocket: number | null;
  orbit: string | null;
  status: string | null;
  schedule: ScheduleWindow | null;
}

export type LaunchFilterKey = keyof LaunchFilters;

export const EMPTY_LAUNCH_FILTERS: LaunchFilters = {
  country: null,
  pad: null,
  agency: null,
  rocket: null,
  orbit: null,
  status: null,
  schedule: null,
};

export interface FilterOption {
  value: string;
  label: string;
}

interface MatchContext {
  padById: ReadonlyMap<number, Pad>;
}

interface OptionContext extends MatchContext {
  agencies: Agency[];
  rockets: Rocket[];
}

// Members use method syntax, which TS checks bivariantly, so a filter typed for
// one key still fits the registry's uniform LaunchFilterDef.
interface FilterDef<K extends LaunchFilterKey> {
  key: K;
  label: string;
  /** The empty option's label, e.g. "Any agency". */
  anyLabel: string;
  /** Stages the control is offered in. Omitted means every stage. */
  stages?: readonly LaunchStage[];
  matches(
    launch: Launch,
    value: NonNullable<LaunchFilters[K]>,
    context: MatchContext,
  ): boolean;
  /** Built from the launches actually present, so no option matches nothing. */
  options(launches: Launch[], context: OptionContext): FilterOption[];
  /** A `<select>` value back to the filter's own type. */
  parse(raw: string): LaunchFilters[K];
}

type LaunchFilterDef = FilterDef<LaunchFilterKey>;

/** Typed authoring: infers `K` from `key` so `matches` and `parse` are typed. */
const defineFilter = <K extends LaunchFilterKey>(
  def: FilterDef<K>,
): LaunchFilterDef => def;

const parseString = (raw: string) => raw || null;
const parseId = (raw: string) => (raw ? Number(raw) : null);

/** How many launches carry each value; missing and empty values are skipped. */
export function countLaunchesBy<V>(
  launches: Launch[],
  valueOf: (launch: Launch) => V | null | undefined,
): Map<V, number> {
  const counts = new Map<V, number>();
  for (const launch of launches) {
    const value = valueOf(launch);
    if (value != null && value !== "") {
      counts.set(value, (counts.get(value) ?? 0) + 1);
    }
  }
  return counts;
}

/** Distinct non-empty values, sorted. */
const distinctValues = (
  launches: Launch[],
  valueOf: (launch: Launch) => string | null | undefined,
) => [...countLaunchesBy(launches, valueOf).keys()].sort();

/** Records of one kind ranked by how many launches reference them. */
function rankByLaunchCount<T extends { id: number; name: string }>(
  launches: Launch[],
  key: "agency_id" | "rocket_id" | "pad_id",
  records: T[],
  label: (record: T) => string,
): FilterOption[] {
  const counts = countLaunchesBy(launches, (launch) => launch[key]);
  return records
    .filter((record) => counts.has(record.id))
    .map((record) => ({ record, count: counts.get(record.id) ?? 0 }))
    .sort(
      (a, b) => b.count - a.count || a.record.name.localeCompare(b.record.name),
    )
    .map(({ record, count }) => ({
      value: String(record.id),
      label: `${label(record)} (${count})`,
    }));
}

/**
 * Every launch-list filter, in display order. The last two are contextual:
 * outcome only means something for launches that have flown, lead time only
 * for launches that haven't.
 */
export const LAUNCH_FILTERS: readonly LaunchFilterDef[] = [
  defineFilter({
    key: "country",
    label: "Country",
    anyLabel: "All countries",
    matches: (launch, value, { padById }) =>
      launch.pad_id != null &&
      padById.get(launch.pad_id)?.country_code === value,
    options: (launches, { padById }) =>
      distinctValues(launches, (launch) =>
        launch.pad_id ? padById.get(launch.pad_id)?.country_code : null,
      ).map((code) => ({ value: code, label: getCountryLabel(code) })),
    parse: parseString,
  }),
  // Also set by clicking a pad on the globe in launches mode.
  defineFilter({
    key: "pad",
    label: "Pad",
    anyLabel: "Any pad",
    matches: (launch, value) => launch.pad_id === value,
    options: (launches, { padById }) =>
      rankByLaunchCount(
        launches,
        "pad_id",
        [...padById.values()],
        (p) => p.name,
      ),
    parse: parseId,
  }),
  defineFilter({
    key: "agency",
    label: "Agency",
    anyLabel: "Any agency",
    matches: (launch, value) => launch.agency_id === value,
    options: (launches, { agencies }) =>
      rankByLaunchCount(
        launches,
        "agency_id",
        agencies,
        (a) => a.abbrev || a.name,
      ),
    parse: parseId,
  }),
  defineFilter({
    key: "rocket",
    label: "Rocket",
    anyLabel: "Any rocket",
    matches: (launch, value) => launch.rocket_id === value,
    options: (launches, { rockets }) =>
      rankByLaunchCount(
        launches,
        "rocket_id",
        rockets,
        (r) => r.full_name || r.name,
      ),
    parse: parseId,
  }),
  defineFilter({
    key: "orbit",
    label: "Orbit",
    anyLabel: "Any orbit",
    matches: (launch, value) => launch.orbit === value,
    options: (launches) =>
      [...countLaunchesBy(launches, (launch) => launch.orbit)]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .map(([orbit, count]) => ({
          value: orbit,
          label: `${orbit} (${count})`,
        })),
    parse: parseString,
  }),
  defineFilter({
    key: "status",
    label: "Outcome",
    anyLabel: "Any outcome",
    stages: ["previous"],
    matches: (launch, value) => launch.status === value,
    options: (launches) =>
      distinctValues(launches, (launch) => launch.status).map((status) => ({
        value: status,
        label: status,
      })),
    parse: parseString,
  }),
  defineFilter({
    key: "schedule",
    label: "When",
    anyLabel: "Any time",
    stages: ["upcoming", "decided"],
    matches: (launch, value) => matchesScheduleWindow(launch, value),
    // Cumulative buckets, so counts overlap by design; empty ones are dropped.
    options: (launches) =>
      SCHEDULE_WINDOWS.flatMap(({ value, label }) => {
        const count = launches.filter((launch) =>
          matchesScheduleWindow(launch, value),
        ).length;
        return count > 0 ? [{ value, label: `${label} (${count})` }] : [];
      }),
    parse: (raw) => (raw as ScheduleWindow) || null,
  }),
];

export const isFilterVisible = (def: LaunchFilterDef, stage: LaunchStage) =>
  !def.stages || def.stages.includes(stage);

/** Visible filters with a value, plus the search box. */
export function countActiveFilters(
  searchQuery: string,
  filters: LaunchFilters,
  stage: LaunchStage,
): number {
  const set = LAUNCH_FILTERS.filter(
    (def) => isFilterVisible(def, stage) && filters[def.key] != null,
  ).length;
  return set + (searchQuery ? 1 : 0);
}

interface LaunchQuery {
  launches: Launch[];
  padById: ReadonlyMap<number, Pad>;
  searchQuery: string;
  filters: LaunchFilters;
  timelineEnabled: boolean;
  timelineDate: Date | null;
}

export interface StageQuery extends LaunchQuery {
  stage: LaunchStage;
}

/**
 * The single launch-filtering implementation. The sidebar list and the globe
 * markers both go through it, which is what keeps them in agreement.
 */
export function getFilteredLaunches(query: LaunchQuery): Launch[] {
  let filtered = [...query.launches];

  if (query.searchQuery) {
    const search = query.searchQuery.toLowerCase();
    filtered = filtered.filter(
      (launch) =>
        launch.name.toLowerCase().includes(search) ||
        launch.mission_name?.toLowerCase().includes(search),
    );
  }

  for (const def of LAUNCH_FILTERS) {
    const value = query.filters[def.key];
    if (!value) continue;
    filtered = filtered.filter((launch) => def.matches(launch, value, query));
  }

  const { timelineEnabled, timelineDate } = query;
  if (timelineEnabled && timelineDate) {
    filtered = filtered.filter(
      (launch) => launch.net && new Date(launch.net) <= timelineDate,
    );
  }

  return filtered.sort(byNetDesc);
}

/** Soonest first for launches still to fly, latest first for flown ones. */
const STAGE_ORDER: Record<LaunchStage, (a: Launch, b: Launch) => number> = {
  upcoming: byNetAsc,
  decided: byNetAsc,
  previous: byNetDesc,
};

export const getActiveLaunches = (query: StageQuery): Launch[] =>
  getFilteredLaunches({
    ...query,
    launches: launchesInStage(query.launches, query.stage),
  }).sort(STAGE_ORDER[query.stage]);

/** Active launches oldest first, the order the globe follows during playback. */
export const getActiveLaunchesChronological = (query: StageQuery): Launch[] =>
  getActiveLaunches(query).sort(byNetAsc);
