import type { Launch } from "../../../api/types";
import { LaunchCard } from "../../../entities/launch/LaunchCard";
import { usePaginatedList } from "../../../hooks/usePaginatedList";
import { EmptyState } from "../../../ui/EmptyState";
import type { EntityLaunchRuns } from "./useEntityLaunches";
import { ViewSection } from "./ViewSection";

const PAGE_SIZE = 10;

/** A titled, paged run of launch cards. */
function LaunchSection({
  title,
  launches,
}: {
  title: string;
  launches: Launch[];
}) {
  const { visibleItems, canLoadMore, loadMore } = usePaginatedList(
    launches,
    PAGE_SIZE,
  );

  if (launches.length === 0) return null;

  const remaining = launches.length - visibleItems.length;

  return (
    <ViewSection title={title} count={launches.length}>
      <div>
        {visibleItems.map((launch) => (
          <LaunchCard key={launch.id} launch={launch} />
        ))}
      </div>

      {canLoadMore && (
        <button type="button" className="view-more-btn" onClick={loadMore}>
          Show {Math.min(remaining, PAGE_SIZE)} more
          <span className="view-more-rest">{remaining} left</span>
        </button>
      )}
    </ViewSection>
  );
}

interface EntityLaunchesProps {
  launches: EntityLaunchRuns;
  /** Numerals over labels, in a ruled row of three. */
  stats: [label: string, value: number][];
  /** The empty-state sentence, e.g. "No launches from this pad on record." */
  empty: string;
}

/** The stat row and launch runs that close every entity detail view. */
export function EntityLaunches({
  launches,
  stats,
  empty,
}: EntityLaunchesProps) {
  return (
    <>
      <div className="view-stats">
        {stats.map(([label, value]) => (
          <div key={label}>
            <div className="view-numeral">{value}</div>
            <div className="view-stat-label">{label}</div>
          </div>
        ))}
      </div>
      <LaunchSection title="Upcoming launches" launches={launches.upcoming} />
      <LaunchSection title="Past launches" launches={launches.past} />
      {launches.all.length === 0 && (
        <EmptyState title={empty} placement="section" />
      )}
    </>
  );
}
