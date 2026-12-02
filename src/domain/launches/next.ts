import type { Launch } from "../../api/types";
import { isDecidedLaunch, isUpcomingLaunch } from "./stages";

// LL2 can lag in flipping a launch to "In Flight", so one at T-0 stays "next" this long.
const LIFTOFF_GRACE_MS = 60 * 60 * 1000;
// LL2 resolves "In Flight" to a result within hours; one older than this is
// stale data (an old snapshot, say) and must not pin the countdown.
const IN_FLIGHT_MAX_AGE_MS = 6 * 60 * 60 * 1000;

const IN_FLIGHT = "In Flight";
const CONFIRMED_STATUSES: readonly string[] = ["Go", IN_FLIGHT];

const netMs = (launch: Launch) =>
  launch.net ? new Date(launch.net).getTime() : Number.NaN;

/**
 * The launch a countdown should follow: one in flight (latest NET), else the
 * soonest upcoming or Go launch. Undated launches never qualify.
 */
export function getNextLaunch(
  launches: Launch[],
  nowMs: number,
): Launch | null {
  let inFlight: Launch | null = null;
  let soonest: Launch | null = null;

  for (const launch of launches) {
    const net = netMs(launch);
    if (Number.isNaN(net)) continue;

    if (launch.status_abbrev === IN_FLIGHT) {
      if (net < nowMs - IN_FLIGHT_MAX_AGE_MS) continue;
      if (!inFlight || net > netMs(inFlight)) inFlight = launch;
      continue;
    }

    if (net < nowMs - LIFTOFF_GRACE_MS) continue;
    // isUpcomingLaunch excludes Go launches (they are "decided"), but they are
    // exactly the ones a countdown should show.
    if (!isUpcomingLaunch(launch) && !isDecidedLaunch(launch)) continue;
    if (!soonest || net < netMs(soonest)) soonest = launch;
  }

  return inFlight ?? soonest;
}

/** Whether the NET is firm enough for a ticking countdown. */
export function isTimeConfirmed(launch: Launch): boolean {
  return Boolean(
    launch.status_abbrev && CONFIRMED_STATUSES.includes(launch.status_abbrev),
  );
}
