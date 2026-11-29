import type { Agency } from "../../api/types";
import { monogram } from "../../domain/format";
import { getCountryLabel } from "../../domain/geo/countries";
import { DetailLayout } from "../../features/sidebar/detail/DetailLayout";
import { EntityLaunches } from "../../features/sidebar/detail/EntityLaunches";
import { FactGrid } from "../../features/sidebar/detail/FactGrid";
import { presentFacts } from "../../features/sidebar/detail/facts";
import { StatRow } from "../../features/sidebar/detail/StatRow";
import { useEntityLaunches } from "../../hooks/useEntityLaunches";
import { useAppStore } from "../../store";
import "./AgencyDetail.css";

export function AgencyDetailView({ item: agency }: { item: Agency }) {
  const rockets = useAppStore((s) => s.rockets);
  const allLaunches = useAppStore((s) => s.launches);

  const { launches, upcomingLaunches, pastLaunches } = useEntityLaunches(
    allLaunches,
    agency.id,
    "agency_id",
  );

  const rocketCount = rockets.filter(
    (r) => r.manufacturer_id === agency.id,
  ).length;
  const padCount = new Set(
    launches.map((l) => l.pad_id).filter((id): id is number => id != null),
  ).size;

  const facts = presentFacts([
    agency.type ? { k: "Type", v: agency.type } : null,
    agency.country_code
      ? { k: "Country", v: getCountryLabel(agency.country_code) }
      : null,
    agency.founding_year
      ? { k: "Founded", v: String(agency.founding_year) }
      : null,
    agency.administrator
      ? { k: "Administrator", v: agency.administrator }
      : null,
    { k: "Status", v: agency.is_active ? "Active" : "Inactive" },
  ]);

  return (
    <DetailLayout title="Agency">
      <div className="agency-identity">
        <div className="agency-crest">
          {agency.logo_url ? (
            <img src={agency.logo_url} alt="" />
          ) : (
            <span className="agency-crest-mono">
              {monogram(agency.abbrev || agency.name)}
            </span>
          )}
        </div>
        <div className="agency-identity-text">
          <h3 className="view-name">{agency.name}</h3>
          {agency.abbrev && <p className="view-sub">{agency.abbrev}</p>}
        </div>
      </div>

      <section className="view-block">
        <div className="view-kicker">Record</div>
        <FactGrid facts={facts} />
      </section>

      {agency.description && (
        <section className="view-block">
          <div className="view-kicker">About</div>
          <p className="view-prose">{agency.description}</p>
        </section>
      )}

      <StatRow
        stats={[
          { label: "Launches", value: launches.length },
          { label: "Rockets", value: rocketCount },
          { label: "Pads used", value: padCount },
        ]}
      />

      <EntityLaunches
        upcoming={upcomingLaunches}
        past={pastLaunches}
        total={launches.length}
        emptyText="This agency is in the database but no launch in the local copy is credited to it."
      />
    </DetailLayout>
  );
}
