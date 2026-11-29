import type { Launch } from "../../api/types";
import { byNetAsc, byNetDesc } from "./sort";

/** The three tabs of the launch list. */
export type LaunchStage = "upcoming" | "decided" | "previous";

// LL2 status abbreviations (/config/launch_statuses/). Display names are not stable.
const UPCOMING_STATUSES: readonly string[] = ["TBD", "TBC", "Hold"];
const DECIDED_STATUSES: readonly string[] = ["Go"];
const PREVIOUS_STATUSES: readonly string[] = [
  "Success",
  "Failure",
  "Partial Failure",
  "In Flight",
  "Deployed",
];

const hasStatus = (launch: Launch, statuses: readonly string[]) =>
  Boolean(launch.status_abbrev && statuses.includes(launch.status_abbrev));

export function isUpcomingLaunch(launch: Launch): boolean {
  if (!launch.net) return false;
  // Decided wins, so a future Go launch is not counted twice.
  if (hasStatus(launch, DECIDED_STATUSES)) return false;

  if (new Date(launch.net) > new Date()) {
    return !hasStatus(launch, PREVIOUS_STATUSES);
  }
  // A slipped launch whose status still says it is coming.
  return hasStatus(launch, UPCOMING_STATUSES);
}

export function isDecidedLaunch(launch: Launch): boolean {
  return hasStatus(launch, DECIDED_STATUSES);
}

export function isPreviousLaunch(launch: Launch): boolean {
  if (!launch.net) return hasStatus(launch, PREVIOUS_STATUSES);
  if (new Date(launch.net) <= new Date()) {
    return !hasStatus(launch, UPCOMING_STATUSES);
  }
  return hasStatus(launch, PREVIOUS_STATUSES);
}

export const getUpcomingLaunches = (launches: Launch[]) =>
  launches.filter(isUpcomingLaunch).sort(byNetAsc);

export const getDecidedLaunches = (launches: Launch[]) =>
  launches.filter(isDecidedLaunch).sort(byNetAsc);

export const getPreviousLaunches = (launches: Launch[]) =>
  launches.filter(isPreviousLaunch).sort(byNetDesc);

export function launchesInStage(launches: Launch[], stage: LaunchStage) {
  if (stage === "upcoming") return getUpcomingLaunches(launches);
  if (stage === "decided") return getDecidedLaunches(launches);
  return getPreviousLaunches(launches);
}

/**
 * Unfiltered per-stage totals. The predicates overlap on purpose (a past-dated
 * Go launch is both Decided and Previous), so each is counted independently.
 */
export function getStageCounts(
  launches: Launch[],
): Record<LaunchStage, number> {
  const counts = { upcoming: 0, decided: 0, previous: 0 };
  for (const launch of launches) {
    if (isUpcomingLaunch(launch)) counts.upcoming += 1;
    if (isDecidedLaunch(launch)) counts.decided += 1;
    if (isPreviousLaunch(launch)) counts.previous += 1;
  }
  return counts;
}
