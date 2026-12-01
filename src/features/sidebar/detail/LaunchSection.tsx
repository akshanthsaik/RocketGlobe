import { useAppStore } from "../../../store";
import { usePaginatedList } from "../../../hooks/usePaginatedList";
import { LaunchCard } from "../../../entities/launch/LaunchCard";
import type { Launch } from "../../../api/types";
import { ViewSection } from "./ViewSection";

const PAGE_SIZE = 10;

interface LaunchSectionProps {
  title: string;
  launches: Launch[];
}

/** A titled, paged run of launch cards inside a detail view. */
export function LaunchSection({ title, launches }: LaunchSectionProps) {
  const selectLaunch = useAppStore((state) => state.selectLaunch);
  const padById = useAppStore((state) => state.padById);
  const rocketById = useAppStore((state) => state.rocketById);
  const agencyById = useAppStore((state) => state.agencyById);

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
          <LaunchCard
            key={launch.id}
            launch={launch}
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
