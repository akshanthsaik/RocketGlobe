import type { Launch } from "../../../api/types";
import { EmptyState } from "../../../ui/EmptyState";
import { LaunchSection } from "./LaunchSection";

interface EntityLaunchesProps {
  upcoming: Launch[];
  past: Launch[];
  /** All of the entity's launches, dated or not. */
  total: number;
  emptyText: string;
}

/** The upcoming and past launch runs that close every entity detail view. */
export function EntityLaunches({
  upcoming,
  past,
  total,
  emptyText,
}: EntityLaunchesProps) {
  return (
    <>
      <LaunchSection title="Upcoming launches" launches={upcoming} />
      <LaunchSection title="Past launches" launches={past} />
      {total === 0 && (
        <EmptyState
          title="No launches on record"
          text={emptyText}
          placement="section"
        />
      )}
    </>
  );
}
