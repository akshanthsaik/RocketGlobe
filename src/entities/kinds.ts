import type { Agency, Launch, Pad, Rocket } from "../api/types";

/** Component-free entity vocabulary, shared by the store and the registry. */
export interface EntityByKind {
  launch: Launch;
  pad: Pad;
  rocket: Rocket;
  agency: Agency;
}

export type EntityKind = keyof EntityByKind;

/** The header's modes, one per entity kind. */
export type GlobeMode = "launches" | "pads" | "rockets" | "agencies";

export type Selection = { [K in EntityKind]: EntityByKind[K] | null };

export const EMPTY_SELECTION: Selection = {
  launch: null,
  pad: null,
  rocket: null,
  agency: null,
};

export type DetailView = {
  [K in EntityKind]: { type: "detail"; kind: K; data?: EntityByKind[K] };
}[EntityKind];

/** A sidebar view-stack entry. */
export type View = { type: "launch-list" } | DetailView;

/**
 * Each non-launch mode roots its sidebar in that kind's detail slot, which
 * shows the list until something is selected. Launches root in their list.
 */
const MODE_ROOT_KIND: Record<GlobeMode, EntityKind | null> = {
  launches: null,
  pads: "pad",
  rockets: "rocket",
  agencies: "agency",
};

export const rootKindForMode = (mode: GlobeMode) => MODE_ROOT_KIND[mode];

export function rootViewForMode(mode: GlobeMode): View {
  const kind = MODE_ROOT_KIND[mode];
  return kind ? { type: "detail", kind } : { type: "launch-list" };
}
