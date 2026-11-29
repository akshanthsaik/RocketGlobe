import type { Launch } from "../../api/types";
import { byNetAsc } from "./sort";

export interface YearBucket {
  year: number;
  count: number;
}

/** Earliest launch to now: the span the timeline scrubs. */
export function computeTimelineRange(launches: Launch[]): [Date, Date] | null {
  let earliest = Number.POSITIVE_INFINITY;

  for (const launch of launches) {
    if (!launch.net) continue;
    const time = new Date(launch.net).getTime();
    if (Number.isNaN(time)) continue;
    if (time < earliest) earliest = time;
  }

  return Number.isFinite(earliest) ? [new Date(earliest), new Date()] : null;
}

/**
 * Launches per calendar year with empty years filled in, so quiet decades keep
 * their width on the axis.
 */
export function getLaunchYearHistogram(launches: Launch[]): YearBucket[] {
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
}

export const peakLaunchYearCount = (buckets: YearBucket[]): number =>
  buckets.reduce((max, bucket) => Math.max(max, bucket.count), 0);

/** Dated launches, oldest first: the sequence timeline playback steps through. */
export const getTimelineLaunches = (launches: Launch[]): Launch[] =>
  launches.filter((launch) => launch.net).sort(byNetAsc);
