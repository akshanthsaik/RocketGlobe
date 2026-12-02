import { useMemo } from "react";
import {
  countActiveFilters,
  getActiveLaunches,
} from "../../domain/launches/filters";
import { ListView } from "../../features/sidebar/ListView";
import { useDebouncedSearch } from "../../hooks/useDebouncedSearch";
import { useAppStore } from "../../store";
import { useLaunchQuery } from "../../store/selectors";
import { EmptyState } from "../../ui/EmptyState";
import { LaunchCard } from "./LaunchCard";
import { LaunchFilterBar } from "./LaunchFilterBar";
import { StageTabs } from "./StageTabs";

export function LaunchList() {
  const query = useLaunchQuery();
  const selectedLaunch = useAppStore((s) => s.selection.launch);
  const setSearchQuery = useAppStore((s) => s.setSearchQuery);
  const clearFilters = useAppStore((s) => s.clearFilters);

  const search = useDebouncedSearch(query.searchQuery, setSearchQuery);
  const launches = useMemo(() => getActiveLaunches(query), [query]);
  const activeFilterCount = countActiveFilters(
    query.searchQuery,
    query.filters,
    query.stage,
  );

  const handleClearFilters = () => {
    clearFilters();
    search.reset();
  };

  const searchOnly = activeFilterCount === 1 && query.searchQuery !== "";
  const emptyTitle =
    activeFilterCount === 0
      ? "No launches in this stage."
      : searchOnly
        ? `No launches match “${query.searchQuery}”.`
        : "No launches match these filters.";

  return (
    <ListView
      search={search}
      placeholder="Search launches by name or mission"
      controls={
        <>
          <StageTabs />
          <LaunchFilterBar
            onClear={activeFilterCount > 0 ? handleClearFilters : undefined}
          />
        </>
      }
      items={launches}
      noun="launches"
      renderItem={(launch) => (
        <LaunchCard
          key={launch.id}
          launch={launch}
          selected={selectedLaunch?.id === launch.id}
        />
      )}
      empty={
        <EmptyState
          title={emptyTitle}
          action={
            activeFilterCount > 0
              ? {
                  label: searchOnly ? "Clear search" : "Clear filters",
                  onClick: handleClearFilters,
                }
              : undefined
          }
        />
      }
    />
  );
}
