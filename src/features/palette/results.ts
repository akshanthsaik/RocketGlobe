import type { Launch } from "../../api/types";
import { byNetAsc } from "../../domain/launches/sort";
import {
  isDecidedLaunch,
  isUpcomingLaunch,
} from "../../domain/launches/stages";
import {
  buildSearchIndex,
  searchIndex,
  type SearchIndex,
} from "../../domain/search/search";
import type { EntityByKind, EntityKind } from "../../entities/kinds";
import {
  ENTITY_ORDER,
  moduleFor,
  type SearchContext,
} from "../../entities/registry";
import { useAppStore } from "../../store";
import { matchCommands, type CommandSync } from "./commands";

const PER_KIND_LIMIT = 5;
const UPCOMING_LIMIT = 5;

export interface PaletteItem {
  key: string;
  title: string;
  subtitle?: string;
  kindLabel: string;
  disabled?: boolean;
  run: () => void;
}

interface PaletteGroup {
  key: string;
  heading: string;
  items: PaletteItem[];
}

export interface EntitySearch {
  indexes: Record<EntityKind, SearchIndex>;
  items: Map<string, PaletteItem>;
  launches: readonly Launch[];
}

const entityKey = (kind: EntityKind, id: number) => `${kind}:${id}`;

const group = (
  key: string,
  heading: string,
  items: PaletteItem[],
): PaletteGroup[] => (items.length > 0 ? [{ key, heading, items }] : []);

/**
 * Switches to the kind's mode, then opens the item. In that order, because
 * setGlobeMode resets the sidebar stack the item is pushed onto.
 */
function openEntity(kind: EntityKind, id: number): void {
  const state = useAppStore.getState();
  state.setGlobeMode(moduleFor(kind).mode);
  if (kind === "launch") {
    const launch = state.launches.find((item) => item.id === id);
    if (launch) state.selectLaunch(launch);
  } else {
    state.navigateTo(kind, id);
  }
}

function indexKind<K extends EntityKind>(
  kind: K,
  collection: readonly EntityByKind[K][],
  context: SearchContext,
  items: Map<string, PaletteItem>,
): SearchIndex {
  const { document, label } = moduleFor(kind).search;
  const docs = collection.map((entity) => {
    const doc = {
      key: entityKey(kind, entity.id),
      kind,
      ...document(entity, context),
    };
    items.set(doc.key, {
      key: doc.key,
      title: doc.title,
      subtitle: doc.subtitle || undefined,
      kindLabel: label,
      run: () => openEntity(kind, entity.id),
    });
    return doc;
  });
  return buildSearchIndex(docs);
}

/** One index per kind, so each kind's best five are found independently. */
export function buildEntitySearch(
  collections: { [K in EntityKind]: readonly EntityByKind[K][] },
  context: SearchContext,
): EntitySearch {
  const items = new Map<string, PaletteItem>();
  const indexes = {} as Record<EntityKind, SearchIndex>;
  for (const kind of ENTITY_ORDER) {
    indexes[kind] = indexKind(kind, collections[kind], context, items);
  }
  return { indexes, items, launches: collections.launch };
}

function lookup(search: EntitySearch, keys: string[]): PaletteItem[] {
  return keys.flatMap((key) => search.items.get(key) ?? []);
}

/** Up to five hits per kind in header order; the next launches for an empty query. */
export function buildEntityGroups(
  query: string,
  search: EntitySearch,
  nowMs: number,
): PaletteGroup[] {
  if (!query.trim()) {
    const upcoming = search.launches
      .filter(
        (launch) =>
          launch.net &&
          Date.parse(launch.net) >= nowMs &&
          (isUpcomingLaunch(launch) || isDecidedLaunch(launch)),
      )
      .sort(byNetAsc)
      .slice(0, UPCOMING_LIMIT);
    return group(
      "upcoming",
      "Upcoming launches",
      lookup(
        search,
        upcoming.map((launch) => entityKey("launch", launch.id)),
      ),
    );
  }

  return ENTITY_ORDER.flatMap((kind) =>
    group(
      kind,
      moduleFor(kind).navLabel,
      lookup(
        search,
        searchIndex(search.indexes[kind], query, PER_KIND_LIMIT).map(
          (hit) => hit.doc.key,
        ),
      ),
    ),
  );
}

export function buildCommandGroups(
  query: string,
  sync: CommandSync,
): PaletteGroup[] {
  const items = matchCommands(query).map((command): PaletteItem => {
    const unavailable = command.unavailable?.(sync) ?? null;
    return {
      key: `command:${command.id}`,
      title: command.label,
      subtitle: unavailable ?? undefined,
      kindLabel: "Command",
      disabled: unavailable !== null,
      run: () => command.run(sync),
    };
  });
  return group("commands", "Commands", items);
}
