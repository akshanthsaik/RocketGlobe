import type { Pad } from "../../api/types";
import { formatCoordinates } from "../../domain/format";
import { getCountryLabel } from "../../domain/geo/countries";
import { DetailLayout } from "../../features/sidebar/detail/DetailLayout";
import { EntityLaunches } from "../../features/sidebar/detail/EntityLaunches";
import { FactGrid } from "../../features/sidebar/detail/FactGrid";
import { presentFacts } from "../../features/sidebar/detail/facts";
import { StatRow } from "../../features/sidebar/detail/StatRow";
import { useEntityLaunches } from "../../hooks/useEntityLaunches";
import { useAppStore } from "../../store";

export function PadDetailView({ item: pad }: { item: Pad }) {
  const allLaunches = useAppStore((s) => s.launches);
  const { launches, upcomingLaunches, pastLaunches } = useEntityLaunches(
    allLaunches,
    pad.id,
    "pad_id",
  );

  const facts = presentFacts([
    { k: "Coordinates", v: formatCoordinates(pad.latitude, pad.longitude) },
    pad.country_code
      ? { k: "Country", v: getCountryLabel(pad.country_code) }
      : null,
    // The feed's lifetime total, which can exceed what the local copy holds.
    pad.total_launch_count != null
      ? { k: "Lifetime flights", v: String(pad.total_launch_count) }
      : null,
  ]);

  return (
    <DetailLayout title="Launch pad">
      <div className="view-lede">
        <h3 className="view-name">{pad.name}</h3>
      </div>

      <section className="view-block">
        <div className="view-kicker">Location</div>
        <FactGrid facts={facts} />
        {pad.map_url && (
          <a
            className="view-link"
            href={pad.map_url}
            target="_blank"
            rel="noreferrer"
          >
            Open on a map
          </a>
        )}
      </section>

      <StatRow
        stats={[
          { label: "In database", value: launches.length },
          { label: "Upcoming", value: upcomingLaunches.length },
          { label: "Flown", value: pastLaunches.length },
        ]}
      />

      <EntityLaunches
        upcoming={upcomingLaunches}
        past={pastLaunches}
        total={launches.length}
        emptyText="This pad is in the database but no launch in the local copy flies from it."
      />
    </DetailLayout>
  );
}
