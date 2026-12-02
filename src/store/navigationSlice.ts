import type { StateCreator } from "zustand";
import type { Launch } from "../api/types";
import {
  EMPTY_SELECTION,
  rootKindForMode,
  rootViewForMode,
  type GlobeMode,
  type Selection,
  type View,
} from "../entities/kinds";
import type { AppState } from "./index";

/** Kinds looked up by id. Launches are selected as objects. */
export type IndexedKind = "pad" | "rocket" | "agency";

const INDEX_FOR_KIND = {
  pad: "padById",
  rocket: "rocketById",
  agency: "agencyById",
} as const;

export interface NavigationSlice {
  globeMode: GlobeMode;
  sidebarViewStack: View[];
  sidebarOpen: boolean;
  selection: Selection;

  /** Leaving launches mode also stops and hides the timeline. */
  setGlobeMode: (mode: GlobeMode) => void;
  pushSidebarView: (view: View) => void;
  popSidebarView: () => void;
  resetSidebarView: () => void;
  toggleSidebar: () => void;

  selectLaunch: (launch: Launch | null) => void;
  /** Select an entity and open its detail view. Never changes globe mode. */
  navigateTo: (kind: IndexedKind, id: number) => void;
  /** Select an entity for the globe inset without touching the sidebar stack. */
  focus: (kind: "pad" | "agency", id: number) => void;
  /** Narrow the launch list to one pad, from a globe click; again clears it. */
  showPadLaunches: (id: number) => void;
}

export const createNavigationSlice: StateCreator<
  AppState,
  [],
  [],
  NavigationSlice
> = (set, get) => ({
  globeMode: "launches",
  sidebarViewStack: [{ type: "launch-list" }],
  sidebarOpen: true,
  selection: EMPTY_SELECTION,

  setGlobeMode: (mode) => {
    if (mode !== "launches") {
      get().pauseTimeline();
      if (get().timelineEnabled) set({ timelineEnabled: false });
    }
    set({ globeMode: mode });
    get().resetSidebarView();
  },

  pushSidebarView: (view) =>
    set({ sidebarViewStack: [...get().sidebarViewStack, view] }),

  popSidebarView: () => {
    const { sidebarViewStack: stack, globeMode, selection } = get();

    if (stack.length <= 1) {
      set({
        sidebarViewStack: [rootViewForMode(globeMode)],
        selection: EMPTY_SELECTION,
      });
      return;
    }

    const popped = stack[stack.length - 1];
    const next = stack.slice(0, -1);
    const previous = next[next.length - 1];
    // Backing out of a detail into its own kind's root slot returns to the
    // list. Backing out of something else (a launch opened from a pad the
    // globe focused) keeps the root showing that selection.
    const backAtRoot =
      previous.type === "launch-list" ||
      (previous.kind === rootKindForMode(globeMode) &&
        (!selection[previous.kind] ||
          (!previous.data &&
            popped.type === "detail" &&
            popped.kind === previous.kind)));

    set(
      backAtRoot
        ? { sidebarViewStack: next, selection: EMPTY_SELECTION }
        : { sidebarViewStack: next },
    );
  },

  resetSidebarView: () =>
    set({
      sidebarViewStack: [rootViewForMode(get().globeMode)],
      selection: EMPTY_SELECTION,
    }),

  toggleSidebar: () => set({ sidebarOpen: !get().sidebarOpen }),

  selectLaunch: (launch) => {
    set({
      selection: { ...get().selection, launch },
      sidebarOpen: launch ? true : get().sidebarOpen,
    });
    if (launch) {
      get().pushSidebarView({ type: "detail", kind: "launch", data: launch });
    }
  },

  navigateTo: (kind, id) => {
    const item = get()[INDEX_FOR_KIND[kind]].get(id);
    if (!item) return;
    set({ selection: { ...get().selection, [kind]: item }, sidebarOpen: true });
    get().pushSidebarView({ type: "detail", kind, data: item } as View);
  },

  focus: (kind, id) => {
    const item = get()[INDEX_FOR_KIND[kind]].get(id);
    if (item) set({ selection: { ...get().selection, [kind]: item } });
  },

  // Reset first: it clears the selection, which would drop the pad's inset.
  showPadLaunches: (id) => {
    get().resetSidebarView();
    get().setFilter("pad", get().filters.pad === id ? null : id);
    get().focus("pad", id);
    set({ sidebarOpen: true });
  },
});
