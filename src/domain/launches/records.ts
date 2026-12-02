import type { Agency, Launch, Pad, Rocket } from "../../api/types";

export interface RecordIndexes {
  padById: ReadonlyMap<number, Pad>;
  rocketById: ReadonlyMap<number, Rocket>;
  agencyById: ReadonlyMap<number, Agency>;
}

/** The pad, rocket and agency a launch references, where the local copy has them. */
export function launchRecords(
  launch: Launch,
  { padById, rocketById, agencyById }: RecordIndexes,
) {
  return {
    pad: launch.pad_id != null ? padById.get(launch.pad_id) : undefined,
    rocket:
      launch.rocket_id != null ? rocketById.get(launch.rocket_id) : undefined,
    agency:
      launch.agency_id != null ? agencyById.get(launch.agency_id) : undefined,
  };
}
