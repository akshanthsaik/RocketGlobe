import { useMemo } from "react";
import type { Launch, LaunchForeignKey } from "../api/types";
import { byNetDesc } from "../domain/launches/sort";

/**
 * One entity's launches, newest first, split into upcoming and past. `now` is
 * read inside the memo so the split matches the launches it came from.
 */
export function useEntityLaunches(
  allLaunches: Launch[],
  entityId: number,
  key: LaunchForeignKey,
) {
  const launches = useMemo(
    () => allLaunches.filter((l) => l[key] === entityId).sort(byNetDesc),
    [allLaunches, entityId, key],
  );

  return useMemo(() => {
    const now = new Date();
    const upcomingLaunches: Launch[] = [];
    const pastLaunches: Launch[] = [];

    for (const launch of launches) {
      if (!launch.net) continue;
      if (new Date(launch.net) > now) {
        upcomingLaunches.push(launch);
      } else {
        pastLaunches.push(launch);
      }
    }

    return { launches, upcomingLaunches, pastLaunches };
  }, [launches]);
}
