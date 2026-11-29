import type { Agency, Launch, Pad, Rocket } from "../../api/types";
import type { GlobeMode } from "../../entities/kinds";
import { normalizeCountryCode } from "../../domain/geo/countries";

export interface AgencyPosition {
  id: number;
  name: string;
  abbrev?: string | null;
  latitude: number;
  longitude: number;
}

/**
 * Agencies have no coordinates of their own, so each sits at the centroid of
 * the distinct pads it has launched from.
 */
export function computeAgencyPositions(
  agencies: Agency[],
  padById: ReadonlyMap<number, Pad>,
  launches: Launch[],
): AgencyPosition[] {
  const sums = new Map<
    number,
    { lat: number; lon: number; padIds: Set<number> }
  >();

  for (const launch of launches) {
    if (!launch.agency_id || !launch.pad_id) continue;
    const pad = padById.get(launch.pad_id);
    if (!pad) continue;

    let entry = sums.get(launch.agency_id);
    if (!entry) {
      entry = { lat: 0, lon: 0, padIds: new Set() };
      sums.set(launch.agency_id, entry);
    }
    if (entry.padIds.has(pad.id)) continue;
    entry.padIds.add(pad.id);
    entry.lat += pad.latitude;
    entry.lon += pad.longitude;
  }

  const positions: AgencyPosition[] = [];
  for (const agency of agencies) {
    const entry = sums.get(agency.id);
    if (!entry || entry.padIds.size === 0) continue;
    positions.push({
      id: agency.id,
      name: agency.name,
      abbrev: agency.abbrev,
      latitude: entry.lat / entry.padIds.size,
      longitude: entry.lon / entry.padIds.size,
    });
  }
  return positions;
}

export function getAgencyCountsByCountry(
  agencies: Agency[],
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const agency of agencies) {
    if (!agency.country_code || agency.country_code === "???") continue;
    const code = normalizeCountryCode(agency.country_code);
    if (code) counts.set(code, (counts.get(code) || 0) + 1);
  }
  return counts;
}

const padIdsOf = (launches: Launch[]) =>
  new Set(launches.map((l) => l.pad_id).filter((id): id is number => !!id));

interface PadsForGlobeInput {
  mode: GlobeMode;
  pads: Pad[];
  launches: Launch[];
  activeLaunches: Launch[];
  padSearchQuery: string;
  timelineEnabled: boolean;
  selectedRocket: Rocket | null;
  selectedAgency: Agency | null;
}

/** Which pads the globe draws in each mode. */
export function selectPadsForGlobe(input: PadsForGlobeInput): Pad[] {
  const { mode, launches } = input;
  let pads = input.pads;

  if (mode === "pads" && input.padSearchQuery) {
    const query = input.padSearchQuery.toLowerCase();
    pads = pads.filter((p) => p.name.toLowerCase().includes(query));
  }

  if (mode === "launches") {
    // During playback every pad stays put and the activity ramp carries the
    // change, so markers do not blink in and out under the scrubber.
    if (input.timelineEnabled) return pads;
    const ids = padIdsOf(input.activeLaunches);
    return pads.filter((p) => ids.has(p.id));
  }

  if (mode === "pads") return pads;

  // Rockets and agencies show only the pads the selected one has flown from.
  const { selectedRocket, selectedAgency } = input;
  let flown: Launch[] | null = null;
  if (mode === "rockets" && selectedRocket) {
    flown = launches.filter((l) => l.rocket_id === selectedRocket.id);
  } else if (mode === "agencies" && selectedAgency) {
    flown = launches.filter((l) => l.agency_id === selectedAgency.id);
  }
  if (!flown) return [];

  const ids = padIdsOf(flown);
  return pads.filter((p) => ids.has(p.id));
}
