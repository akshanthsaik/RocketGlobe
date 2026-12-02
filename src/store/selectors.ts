import { useShallow } from "zustand/react/shallow";
import type { Launch } from "../api/types";
import type { StageQuery } from "../domain/launches/filters";
import { launchRecords } from "../domain/launches/records";
import { useAppStore } from "./index";

/** The launch query exactly as the list and the globe both read it. */
export function useLaunchQuery(): StageQuery {
  return useAppStore(
    useShallow((s) => ({
      launches: s.launches,
      padById: s.padById,
      stage: s.launchStage,
      searchQuery: s.searchQuery,
      filters: s.filters,
      timelineEnabled: s.timelineEnabled,
      timelineDate: s.timelineDate,
    })),
  );
}

export function useLaunchRecords(launch: Launch) {
  const indexes = useAppStore(
    useShallow((s) => ({
      padById: s.padById,
      rocketById: s.rocketById,
      agencyById: s.agencyById,
    })),
  );
  return launchRecords(launch, indexes);
}
