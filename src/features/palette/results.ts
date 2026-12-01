import type { Launch } from "../../api/types";
import { byNetAsc } from "../../domain/launches/sort";
import {
  isDecidedLaunch,
  isUpcomingLaunch,
} from "../../domain/launches/stages";
import {
  buildSearchIndex,
  searchIndex,
  type SearchDocument,
  type SearchIndex,
} from "../../domain/search/search";
import type { EntityByKind, EntityKind } from "../../entities/kinds";
import {
  ENTITY_ORDER,
  moduleFor,
  type SearchContext,
} from "../../entities/registry";
import {
  matchCommands,
  type CommandSync,
  type PaletteCommand,
} from "./commands";

const PER_KIND_LIMIT = 5;
const UPCOMING_LIMIT = 5;

export type EntityCollections = {
  [K in EntityKind]: readonly EntityByKind[K][];
};

interface EntityEntry {
  doc: SearchDocument;
  kind: EntityKind;
  id: number;
}

export interface EntitySearch {
  indexes: Record<EntityKind, SearchIndex>;
  entries: Map<string, EntityEntry>;
  launches: readonly Launch[];
}

interface PaletteRow {
  key: string;
  title: string;
  subtitle?: string;
  kindLabel: string;
}

export type PaletteItem = PaletteRow &
  (
    | { type: "command"; command: PaletteCommand; unavailable: string | null }
    | { type: "entity"; kind: EntityKind; id: number }
  );

export interface PaletteGroup {
  key: string;
  heading: string;
  items: PaletteItem[];
}

const entityKey = (kind: EntityKind, id: number) => `${kind}:${id}`;

function entriesFor<K extends EntityKind>(
  kind: K,
  items: readonly EntityByKind[K][],
  context: SearchContext,
): EntityEntry[] {
  const { document } = moduleFor(kind).search;
  return items.map((item) => ({
    kind,
    id: item.id,
    doc: { key: entityKey(kind, item.id), kind, ...document(item, context) },
  }));
}

/** One index per kind, so each kind's best five are found independently. */
export function buildEntitySearch(
  collections: EntityCollections,
  context: SearchContext,
): EntitySearch {
  const entries = new Map<string, EntityEntry>();
  const indexes = {} as Record<EntityKind, SearchIndex>;
  for (const kind of ENTITY_ORDER) {
    const kindEntries = entriesFor(kind, collections[kind], context);
    for (const entry of kindEntries) entries.set(entry.doc.key, entry);
    indexes[kind] = buildSearchIndex(kindEntries.map((entry) => entry.doc));
  }
  return { indexes, entries, launches: collections.launch };
}

const entityItem = ({ doc, kind, id }: EntityEntry): PaletteItem => ({
  type: "entity",
  key: doc.key,
  title: doc.title,
  subtitle: doc.subtitle || undefined,
  kindLabel: moduleFor(kind).search.label,
  kind,
  id,
});

function nextUpcoming(launches: readonly Launch[], nowMs: number): Launch[] {
  return launches
    .filter(
      (launch) =>
        launch.net &&
        Date.parse(launch.net) >= nowMs &&
        (isUpcomingLaunch(launch) || isDecidedLaunch(launch)),
    )
    .sort(byNetAsc)
    .slice(0, UPCOMING_LIMIT);
}

/** Up to five hits per kind in header order; the next launches for an empty query. */
export function buildEntityGroups(
  query: string,
  search: EntitySearch,
  nowMs: number,
): PaletteGroup[] {
  if (!query.trim()) {
    const items = nextUpcoming(search.launches, nowMs).flatMap((launch) => {
      const entry = search.entries.get(entityKey("launch", launch.id));
      return entry ? [entityItem(entry)] : [];
    });
    return items.length > 0
      ? [{ key: "upcoming", heading: "Upcoming launches", items }]
      : [];
  }

  return ENTITY_ORDER.flatMap((kind) => {
    const items = searchIndex(
      search.indexes[kind],
      query,
      PER_KIND_LIMIT,
    ).flatMap((hit) => {
      const entry = search.entries.get(hit.doc.key);
      return entry ? [entityItem(entry)] : [];
    });
    return items.length > 0
      ? [{ key: kind, heading: moduleFor(kind).navLabel, items }]
      : [];
  });
}

export function buildCommandGroup(
  query: string,
  sync: CommandSync,
): PaletteGroup | null {
  const items = matchCommands(query).map((command): PaletteItem => {
    const unavailable = command.unavailable?.(sync) ?? null;
    return {
      type: "command",
      key: `command:${command.id}`,
      title: command.label,
      subtitle: unavailable ?? undefined,
      kindLabel: "Command",
      command,
      unavailable,
    };
  });
  return items.length > 0
    ? { key: "commands", heading: "Commands", items }
    : null;
}
