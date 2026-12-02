import { useMemo } from "react";
import type { Launch, LaunchForeignKey } from "../../../api/types";
import { byNetDesc } from "../../../domain/launches/sort";
import { useAppStore } from "../../../store";

/**
 * One entity's launches, newest first, split into upcoming and past. `now` is
 * read inside the memo so the split matches the launches it came from.
 */
export function useEntityLaunches(key: LaunchForeignKey, id: number) {
  const launches = useAppStore((s) => s.launches);

  return useMemo(() => {
    const all = launches.filter((l) => l[key] === id).sort(byNetDesc);
    const now = new Date();
    const upcoming: Launch[] = [];
    const past: Launch[] = [];
    for (const launch of all) {
      if (launch.net)
        (new Date(launch.net) > now ? upcoming : past).push(launch);
    }
    return { all, upcoming, past };
  }, [launches, key, id]);
}

export type EntityLaunchRuns = ReturnType<typeof useEntityLaunches>;
