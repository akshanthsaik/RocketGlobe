import type { Launch } from "../../api/types";
import { byNetAsc, byNetDesc } from "./sort";

/** The three tabs of the launch list. */
export type LaunchStage = "upcoming" | "decided" | "previous";

const UPCOMING_STATUSES: readonly string[] = [
  "TBD",
  "TBC",
  "On Hold",
  "To Be Confirmed",
  "To Be Determined",
];
const DECIDED_STATUSES: readonly string[] = ["Go for Launch", "Go"];
const PREVIOUS_STATUSES: readonly string[] = [
  "Success",
  "Failure",
  "Partial Failure",
  "Success (Partial Failure)",
];

export function isUpcomingLaunch(launch: Launch): boolean {
  if (!launch.net) return false;
  // Decided wins, so a future Go launch is not counted twice.
  if (launch.status && DECIDED_STATUSES.includes(launch.status)) return false;

  if (new Date(launch.net) > new Date()) {
    return !(launch.status && PREVIOUS_STATUSES.includes(launch.status));
  }
  // A slipped launch whose status still says it is coming.
  return Boolean(launch.status && UPCOMING_STATUSES.includes(launch.status));
}

export function isDecidedLaunch(launch: Launch): boolean {
  return Boolean(launch.status && DECIDED_STATUSES.includes(launch.status));
}

export function isPreviousLaunch(launch: Launch): boolean {
  const hasPreviousStatus = Boolean(
    launch.status && PREVIOUS_STATUSES.includes(launch.status),
  );
  if (!launch.net) return hasPreviousStatus;

  if (new Date(launch.net) <= new Date()) {
    return !(launch.status && UPCOMING_STATUSES.includes(launch.status));
  }
  return hasPreviousStatus;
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
