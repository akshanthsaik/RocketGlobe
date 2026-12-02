import type { Launch } from "../../api/types";
import { formatDateShort } from "../../domain/format";
import { splitLaunchName } from "../../domain/launches/name";
import { launchRecords } from "../../domain/launches/records";
import type { SearchContext, SearchFields } from "../registry";
import { compact } from "../searchTerms";

// Above any past NET in ms, so every upcoming launch outranks every past one.
const UPCOMING_RANK_BASE = 1e14;

/** Upcoming launches first, soonest highest; then past ones, most recent highest. */
function launchRank(net: string | null | undefined, nowMs: number): number {
  const netMs = net ? Date.parse(net) : Number.NaN;
  if (Number.isNaN(netMs)) return 0;
  return netMs >= nowMs ? UPCOMING_RANK_BASE - netMs : netMs;
}

export function launchSearchFields(
  launch: Launch,
  context: SearchContext,
): SearchFields {
  const { vehicle, mission } = splitLaunchName(launch.name);
  const { pad, rocket, agency } = launchRecords(launch, context);

  return {
    title: mission,
    subtitle: compact([
      vehicle ?? rocket?.full_name ?? rocket?.name,
      pad?.name,
      launch.net ? formatDateShort(launch.net) : null,
    ]).join(" · "),
    terms: compact([
      launch.name,
      vehicle,
      rocket?.full_name,
      rocket?.name,
      pad?.name,
      agency?.name,
      agency?.abbrev,
      launch.orbit,
    ]),
    rank: launchRank(launch.net, context.nowMs),
  };
}
