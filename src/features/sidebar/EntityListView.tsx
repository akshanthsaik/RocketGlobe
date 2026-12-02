import { useMemo, useState } from "react";
import { useDebouncedSearch } from "../../hooks/useDebouncedSearch";
import { useEntityLaunchCounts } from "../../hooks/useEntityLaunchCounts";
import { useAppStore, type AppState } from "../../store";
import type { IndexedKind } from "../../store/navigationSlice";
import { ChipGroup, type Choice } from "../../ui/ChipGroup";
import { EmptyState } from "../../ui/EmptyState";
import { EntityRow, type EntityRowContent } from "./EntityRow";
import { ListView } from "./ListView";

type SortKey = "launches" | "name";

/** Everything one entity kind's list needs; the view itself is shared. */
export interface EntityListConfig<T extends { id: number; name: string }> {
  kind: IndexedKind;
  select: (state: AppState) => T[];
  /** Plural noun for the "12 of 40 pads" line and the empty state. */
  noun: string;
  placeholder: string;
  searchText: (item: T) => (string | null | undefined)[];
  /** An optional exclusive filter; its first choice must match everything. */
  chips?: {
    choices: readonly Choice<string>[];
    matches: (item: T, chip: string) => boolean;
  };
  sortChoices: readonly Choice<SortKey>[];
  row: (item: T) => EntityRowContent;
}

export function EntityListView<T extends { id: number; name: string }>({
  config,
}: {
  config: EntityListConfig<T>;
}) {
  const items = useAppStore(config.select);
  const launches = useAppStore((s) => s.launches);
  const navigateTo = useAppStore((s) => s.navigateTo);
  const committedQuery = useAppStore((s) => s.entitySearch[config.kind]);
  const setEntitySearch = useAppStore((s) => s.setEntitySearch);

  const [sortBy, setSortBy] = useState<SortKey>("launches");
  const [chip, setChip] = useState(config.chips?.choices[0].value ?? "");
  const search = useDebouncedSearch(committedQuery, (query) =>
    setEntitySearch(config.kind, query),
  );

  const counts = useEntityLaunchCounts(launches, `${config.kind}_id`);

  const rows = useMemo(() => {
    const query = committedQuery.toLowerCase();
    let matched = items.filter((item) =>
      config
        .searchText(item)
        .some((text) => text?.toLowerCase().includes(query)),
    );
    if (config.chips) {
      const { matches } = config.chips;
      matched = matched.filter((item) => matches(item, chip));
    }

    return matched
      .map((item) => ({ item, launchCount: counts.get(item.id) || 0 }))
      .sort((a, b) =>
        sortBy === "launches"
          ? b.launchCount - a.launchCount
          : a.item.name.localeCompare(b.item.name),
      );
  }, [items, counts, committedQuery, sortBy, chip, config]);

  // "retired rockets" under a narrowing chip; the first chip matches everything.
  const chipChoice = config.chips?.choices.find((c) => c.value === chip);
  const chipNoun =
    chipChoice && chipChoice !== config.chips?.choices[0]
      ? `${chipChoice.label.toLowerCase()} ${config.noun}`
      : config.noun;

  const clearSearch = () => {
    search.reset();
    setEntitySearch(config.kind, "");
  };

  return (
    <ListView
      search={search}
      placeholder={config.placeholder}
      controls={
        config.chips && (
          <ChipGroup
            choices={config.chips.choices}
            value={chip}
            onChange={setChip}
            label={`Show ${config.noun}`}
            fill
          />
        )
      }
      items={rows}
      noun={config.noun}
      head={
        <div className="list-colhead">
          <ChipGroup
            choices={config.sortChoices}
            value={sortBy}
            onChange={setSortBy}
            label="Sort order"
          />
          <span className="list-colhead-label">Launches</span>
        </div>
      }
      renderItem={({ item, launchCount }) => (
        <EntityRow
          key={item.id}
          {...config.row(item)}
          launchCount={launchCount}
          onOpen={() => navigateTo(config.kind, item.id)}
        />
      )}
      empty={
        committedQuery ? (
          <EmptyState
            title={`No ${config.noun} match “${committedQuery}”.`}
            action={{ label: "Clear search", onClick: clearSearch }}
          />
        ) : (
          <EmptyState title={`No ${chipNoun} in the local copy.`} />
        )
      }
    />
  );
}
