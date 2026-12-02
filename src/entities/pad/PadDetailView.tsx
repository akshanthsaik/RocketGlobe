import type { Pad } from "../../api/types";
import { formatCoordinates } from "../../domain/format";
import { getCountryLabel } from "../../domain/geo/countries";
import { DetailLayout } from "../../features/sidebar/detail/DetailLayout";
import { EntityLaunches } from "../../features/sidebar/detail/EntityLaunches";
import { FactList } from "../../features/sidebar/detail/FactList";
import { presentFacts } from "../../features/sidebar/detail/facts";
import { useEntityLaunches } from "../../features/sidebar/detail/useEntityLaunches";

export function PadDetailView({ item: pad }: { item: Pad }) {
  const launches = useEntityLaunches("pad_id", pad.id);

  const facts = presentFacts([
    ["Coordinates", formatCoordinates(pad.latitude, pad.longitude)],
    ["Country", pad.country_code && getCountryLabel(pad.country_code)],
    // The feed's lifetime total, which can exceed what the local copy holds.
    ["Lifetime flights", String(pad.total_launch_count)],
  ]);

  return (
    <DetailLayout title="Launch pad">
      <div className="view-lede">
        <h3 className="view-name">{pad.name}</h3>
      </div>

      <section className="view-block">
        <div className="view-kicker">Location</div>
        <FactList facts={facts} />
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

      <EntityLaunches
        launches={launches}
        stats={[
          ["In database", launches.all.length],
          ["Upcoming", launches.upcoming.length],
          ["Flown", launches.past.length],
        ]}
        empty="No launches from this pad on record."
      />
    </DetailLayout>
  );
}
