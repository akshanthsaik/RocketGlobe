import { create } from "zustand";
import { createDataSlice, type DataSlice } from "./dataSlice";
import { createFiltersSlice, type FiltersSlice } from "./filtersSlice";
import { createNavigationSlice, type NavigationSlice } from "./navigationSlice";
import { createTimelineSlice, type TimelineSlice } from "./timelineSlice";

export type AppState = DataSlice &
  NavigationSlice &
  FiltersSlice &
  TimelineSlice;

export const useAppStore = create<AppState>()((...args) => ({
  ...createDataSlice(...args),
  ...createNavigationSlice(...args),
  ...createFiltersSlice(...args),
  ...createTimelineSlice(...args),
}));
