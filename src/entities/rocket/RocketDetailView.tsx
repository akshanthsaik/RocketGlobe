import type { Rocket } from "../../api/types";
import { formatNumber } from "../../domain/format";
import { DetailLayout } from "../../features/sidebar/detail/DetailLayout";
import { EntityLaunches } from "../../features/sidebar/detail/EntityLaunches";
import { FactList } from "../../features/sidebar/detail/FactList";
import { presentFacts } from "../../features/sidebar/detail/facts";
import { RelatedLink } from "../../features/sidebar/detail/RelatedLink";
import { useEntityLaunches } from "../../features/sidebar/detail/useEntityLaunches";
import { ViewSection } from "../../features/sidebar/detail/ViewSection";
import { useAppStore } from "../../store";
import { StatusMark } from "../../ui/StatusMark";
import "./RocketDetail.css";

/** Bars are drawn against fixed references sized past the largest vehicles
 *  flown, so a bar means the same thing on every rocket's page. */
const REFERENCE_HEIGHT_M = 120;
const REFERENCE_PAYLOAD_KG = 150_000;

/** Keeps small payloads from rendering as an invisible sliver. */
const MIN_BAR_PERCENT = 1.5;

export function RocketDetailView({ item: rocket }: { item: Rocket }) {
  const navigateTo = useAppStore((s) => s.navigateTo);
  const agencyById = useAppStore((s) => s.agencyById);
  const launches = useEntityLaunches("rocket_id", rocket.id);

  const manufacturer =
    rocket.manufacturer_id != null
      ? agencyById.get(rocket.manufacturer_id)
      : undefined;

  // Every spec is nullable in the feed; absent ones are dropped, not zeroed.
  const measure = (value: number | null | undefined, unit: string) =>
    value != null && `${formatNumber(value)} ${unit}`;
  const specs = presentFacts([
    ["Family", rocket.family],
    ["Variant", rocket.variant],
    ["Height", measure(rocket.length, "m")],
    ["Diameter", measure(rocket.diameter, "m")],
    ["Launch mass", measure(rocket.launch_mass, "t")],
    ["Thrust", measure(rocket.thrust, "kN")],
    [
      "Reusable",
      rocket.is_reusable != null && (rocket.is_reusable ? "Yes" : "Expendable"),
    ],
  ]);

  const payloads = [
    { key: "Low Earth orbit", value: rocket.leo_capacity },
    { key: "Geostationary transfer", value: rocket.gto_capacity },
  ].filter(
    (bar): bar is { key: string; value: number } =>
      bar.value != null && bar.value > 0,
  );

  const silhouettePercent =
    rocket.length != null
      ? Math.max(4, Math.min(100, (rocket.length / REFERENCE_HEIGHT_M) * 100))
      : null;

  const lineage = [rocket.family, rocket.variant].filter(Boolean).join(" · ");

  return (
    <DetailLayout title="Rocket">
      <div className="view-lede">
        <h3 className="view-name">{rocket.full_name || rocket.name}</h3>
        <StatusMark
          tone={rocket.is_active ? "solid" : "outline"}
          label={rocket.is_active ? "Flying" : "Retired"}
        />
      </div>
      {lineage && <p className="view-sub">{lineage}</p>}

      {specs.length > 0 && (
        <section className="view-block">
          <div className="view-kicker">Specifications</div>
          <div className="spec-layout">
            {silhouettePercent != null && (
              <div
                className="silhouette"
                role="img"
                aria-label={`Height ${rocket.length} metres, drawn against a ${REFERENCE_HEIGHT_M} metre reference`}
              >
                <div
                  className="silhouette-body"
                  style={{ height: `${silhouettePercent}%` }}
                />
              </div>
            )}
            <FactList facts={specs} />
          </div>
        </section>
      )}

      {payloads.length > 0 && (
        <section className="view-block">
          <div className="view-kicker">Payload to orbit</div>
          {payloads.map((bar) => (
            <div key={bar.key} className="payload">
              <div className="payload-head">
                <span className="payload-key">{bar.key}</span>
                <span className="payload-value">
                  {formatNumber(bar.value)} kg
                </span>
              </div>
              <div className="payload-track">
                <div
                  className="payload-fill"
                  style={{
                    width: `${Math.max(
                      MIN_BAR_PERCENT,
                      Math.min(100, (bar.value / REFERENCE_PAYLOAD_KG) * 100),
                    )}%`,
                  }}
                />
              </div>
            </div>
          ))}
          <p className="view-note">
            Bars share one scale: full width is{" "}
            {formatNumber(REFERENCE_PAYLOAD_KG / 1000)} tonnes, so they can be
            read across rockets, not just against each other.
          </p>
        </section>
      )}

      {rocket.description && (
        <section className="view-block">
          <p className="view-prose">{rocket.description}</p>
        </section>
      )}

      {manufacturer && (
        <ViewSection title="Related">
          <RelatedLink
            kind="Manufacturer"
            title={manufacturer.name}
            onClick={() => navigateTo("agency", manufacturer.id)}
          />
        </ViewSection>
      )}

      <EntityLaunches
        launches={launches}
        stats={[
          ["Total", launches.all.length],
          ["Upcoming", launches.upcoming.length],
          ["Flown", launches.past.length],
        ]}
        empty="No launches of this rocket on record."
      />
    </DetailLayout>
  );
}
