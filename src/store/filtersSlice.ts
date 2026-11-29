import type { StateCreator } from "zustand";
import {
  EMPTY_LAUNCH_FILTERS,
  type LaunchFilterKey,
  type LaunchFilters,
} from "../domain/launches/filters";
import type { LaunchStage } from "../domain/launches/stages";
import type { IndexedKind } from "./navigationSlice";
import type { AppState } from "./index";

const EMPTY_ENTITY_SEARCH: Record<IndexedKind, string> = {
  pad: "",
  rocket: "",
  agency: "",
};

export interface FiltersSlice {
  launchStage: LaunchStage;
  searchQuery: string;
  /** Each entity list's own search box. */
  entitySearch: Record<IndexedKind, string>;
  filters: LaunchFilters;

  /** The timeline only reaches past launches, so leaving Previous turns it off. */
  setLaunchStage: (stage: LaunchStage) => void;
  setSearchQuery: (query: string) => void;
  setEntitySearch: (kind: IndexedKind, query: string) => void;
  setFilter: (
    key: LaunchFilterKey,
    value: LaunchFilters[LaunchFilterKey],
  ) => void;
  clearFilters: () => void;
}

export const createFiltersSlice: StateCreator<
  AppState,
  [],
  [],
  FiltersSlice
> = (set, get) => ({
  launchStage: "upcoming",
  searchQuery: "",
  entitySearch: EMPTY_ENTITY_SEARCH,
  filters: EMPTY_LAUNCH_FILTERS,

  setLaunchStage: (stage) =>
    set({
      launchStage: stage,
      timelineEnabled: stage === "previous" ? get().timelineEnabled : false,
    }),

  setSearchQuery: (query) => set({ searchQuery: query }),

  setEntitySearch: (kind, query) =>
    set({ entitySearch: { ...get().entitySearch, [kind]: query } }),

  setFilter: (key, value) =>
    set({ filters: { ...get().filters, [key]: value } }),

  clearFilters: () =>
    set({
      searchQuery: "",
      entitySearch: EMPTY_ENTITY_SEARCH,
      filters: EMPTY_LAUNCH_FILTERS,
      timelineDate: null,
    }),
});
