import type { Agency } from "../../api/types";
import { monogram } from "../../domain/format";
import { getCountryLabel } from "../../domain/geo/countries";
import { DetailLayout } from "../../features/sidebar/detail/DetailLayout";
import { EntityLaunches } from "../../features/sidebar/detail/EntityLaunches";
import { FactList } from "../../features/sidebar/detail/FactList";
import { presentFacts } from "../../features/sidebar/detail/facts";
import { useEntityLaunches } from "../../features/sidebar/detail/useEntityLaunches";
import { useAppStore } from "../../store";
import "./AgencyDetail.css";

export function AgencyDetailView({ item: agency }: { item: Agency }) {
  const rockets = useAppStore((s) => s.rockets);
  const launches = useEntityLaunches("agency_id", agency.id);

  const rocketCount = rockets.filter(
    (r) => r.manufacturer_id === agency.id,
  ).length;
  const padCount = new Set(
    launches.all.map((l) => l.pad_id).filter((id) => id != null),
  ).size;

  const facts = presentFacts([
    ["Type", agency.type],
    ["Country", agency.country_code && getCountryLabel(agency.country_code)],
    ["Founded", agency.founding_year ? String(agency.founding_year) : null],
    ["Administrator", agency.administrator],
    ["Status", agency.is_active ? "Active" : "Inactive"],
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
        <FactList facts={facts} />
      </section>

      {agency.description && (
        <section className="view-block">
          <div className="view-kicker">About</div>
          <p className="view-prose">{agency.description}</p>
        </section>
      )}

      <EntityLaunches
        launches={launches}
        stats={[
          ["Launches", launches.all.length],
          ["Rockets", rocketCount],
          ["Pads used", padCount],
        ]}
        empty="No launches credited to this agency on record."
      />
    </DetailLayout>
  );
}
