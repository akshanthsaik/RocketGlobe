import { useShallow } from "zustand/react/shallow";
import type { StageQuery } from "../domain/launches/filters";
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
