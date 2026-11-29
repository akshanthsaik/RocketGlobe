import type { ComponentType } from "react";
import { agencyModule } from "./agency";
import type { EntityByKind, EntityKind, GlobeMode } from "./kinds";
import { launchModule } from "./launch";
import { padModule } from "./pad";
import { rocketModule } from "./rocket";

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
