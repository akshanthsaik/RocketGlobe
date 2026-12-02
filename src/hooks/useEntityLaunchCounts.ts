import { useMemo } from "react";
import type { Launch, LaunchForeignKey } from "../api/types";
import { countLaunchesBy } from "../domain/launches/filters";

/** Number of launches per entity id, keyed by one of Launch's foreign keys. */
export const useEntityLaunchCounts = (
  launches: Launch[],
  key: LaunchForeignKey,
): Map<number, number> =>
  useMemo(
    () => countLaunchesBy(launches, (launch) => launch[key]),
    [launches, key],
  );
