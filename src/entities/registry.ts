import type { ComponentType } from "react";
import type { Agency, Pad, Rocket } from "../api/types";
import type { SearchDocument } from "../domain/search/search";
import { agencyModule } from "./agency";
import type { EntityByKind, EntityKind, GlobeMode } from "./kinds";
import { launchModule } from "./launch";
import { padModule } from "./pad";
import { rocketModule } from "./rocket";

/** Lookups a search document can draw on beyond the item itself. */
export interface SearchContext {
  padById: Map<number, Pad>;
  rocketById: Map<number, Rocket>;
  agencyById: Map<number, Agency>;
  nowMs: number;
}

export type SearchFields = Omit<SearchDocument, "key" | "kind">;

/** Everything the app shell needs to know about one entity kind. */
export interface EntityModule<K extends EntityKind> {
  kind: K;
  mode: GlobeMode;
  /** Header navigation label. */
  navLabel: string;
  /** Breadcrumb for the kind's slot while nothing in it is selected. */
  rootLabel: string;
  /** Label for the kind's total in the globe stats overlay. */
  statLabel: string;
  title: (item: EntityByKind[K]) => string;
  ListView: ComponentType;
  DetailView: ComponentType<{ item: EntityByKind[K] }>;
  /** How the command palette finds this kind. */
  search: {
    /** Singular kind name, shown quietly on each result. */
    label: string;
    document: (item: EntityByKind[K], context: SearchContext) => SearchFields;
  };
}

/** Registered kinds. Adding a kind means adding it here and to ENTITY_ORDER. */
const ENTITY_MODULES: { [K in EntityKind]: EntityModule<K> } = {
  launch: launchModule,
  pad: padModule,
  rocket: rocketModule,
  agency: agencyModule,
};

/** Header order. */
export const ENTITY_ORDER: readonly EntityKind[] = [
  "launch",
  "pad",
  "rocket",
  "agency",
];

export function moduleFor<K extends EntityKind>(kind: K): EntityModule<K> {
  return ENTITY_MODULES[kind];
}

export function entityTitle<K extends EntityKind>(
  kind: K,
  item: EntityByKind[K],
): string {
  return moduleFor(kind).title(item);
}
