import { useMemo } from "react";
import {
  countActiveFilters,
  getActiveLaunches,
} from "../../domain/launches/filters";
import { useDebouncedSearch } from "../../hooks/useDebouncedSearch";
import { usePaginatedList } from "../../hooks/usePaginatedList";
import { useAppStore } from "../../store";
import { useLaunchQuery } from "../../store/selectors";
import { EmptyState } from "../../ui/EmptyState";
import { LoadMoreButton } from "../../ui/LoadMoreButton";
import { SearchField } from "../../ui/SearchField";
import "../../features/sidebar/ListView.css";
import { LaunchCard } from "./LaunchCard";
import { LaunchFilterBar } from "./LaunchFilterBar";
import { StageTabs } from "./StageTabs";

const PAGE_SIZE = 150;

export function LaunchList() {
  const query = useLaunchQuery();
  const selectedLaunch = useAppStore((s) => s.selection.launch);
  const selectLaunch = useAppStore((s) => s.selectLaunch);
  const setSearchQuery = useAppStore((s) => s.setSearchQuery);
  const clearFilters = useAppStore((s) => s.clearFilters);
  const padById = useAppStore((s) => s.padById);
  const rocketById = useAppStore((s) => s.rocketById);
  const agencyById = useAppStore((s) => s.agencyById);

  const search = useDebouncedSearch(query.searchQuery, setSearchQuery);
  const launches = useMemo(() => getActiveLaunches(query), [query]);
  const activeFilterCount = countActiveFilters(
    query.searchQuery,
    query.filters,
    query.stage,
  );

  const { visibleItems, visibleCount, canLoadMore, loadMore, onScroll } =
    usePaginatedList(launches, PAGE_SIZE);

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
    <div className="list-view">
      <div className="list-view-header">
        <SearchField
          value={search.input}
          onChange={search.onChange}
          placeholder="Search launches by name or mission"
        />
        <StageTabs />
        <LaunchFilterBar
          onClear={activeFilterCount > 0 ? handleClearFilters : undefined}
        />
        <div className="result-count">
          {Math.min(visibleCount, launches.length)} of {launches.length}{" "}
          launches
        </div>
      </div>

      <div className="list-view-scroll" onScroll={onScroll}>
        {visibleItems.map((launch) => (
          <LaunchCard
            key={launch.id}
            launch={launch}
            selected={selectedLaunch?.id === launch.id}
            pad={launch.pad_id ? padById.get(launch.pad_id) : undefined}
            rocket={
              launch.rocket_id ? rocketById.get(launch.rocket_id) : undefined
            }
            agency={
              launch.agency_id ? agencyById.get(launch.agency_id) : undefined
            }
            onClick={() => selectLaunch(launch)}
          />
        ))}
        {launches.length === 0 && (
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
        )}
        {canLoadMore && <LoadMoreButton onClick={loadMore} />}
      </div>
    </div>
  );
}
