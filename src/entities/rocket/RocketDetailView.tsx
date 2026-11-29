import type { Rocket } from "../../api/types";
import { formatNumber, monogram } from "../../domain/format";
import { DetailLayout } from "../../features/sidebar/detail/DetailLayout";
import { EntityLaunches } from "../../features/sidebar/detail/EntityLaunches";
import { StatRow } from "../../features/sidebar/detail/StatRow";
import { useEntityLaunches } from "../../hooks/useEntityLaunches";
import { useAppStore } from "../../store";
import { StatusBadge } from "../../ui/StatusBadge";
import { ThreadLink } from "../../ui/ThreadLink";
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
  const allLaunches = useAppStore((s) => s.launches);

  const { launches, upcomingLaunches, pastLaunches } = useEntityLaunches(
    allLaunches,
    rocket.id,
    "rocket_id",
  );

  const manufacturer =
    rocket.manufacturer_id != null
      ? agencyById.get(rocket.manufacturer_id)
      : undefined;

  // Every spec is nullable in the feed; absent ones are dropped, not zeroed.
  const specs: { key: string; value: string }[] = [
    rocket.family ? { key: "Family", value: rocket.family } : null,
    rocket.variant ? { key: "Variant", value: rocket.variant } : null,
    rocket.length != null
      ? { key: "Height", value: `${formatNumber(rocket.length)} m` }
      : null,
    rocket.diameter != null
      ? { key: "Diameter", value: `${formatNumber(rocket.diameter)} m` }
      : null,
    rocket.launch_mass != null
      ? { key: "Launch mass", value: `${formatNumber(rocket.launch_mass)} t` }
      : null,
    rocket.thrust != null
      ? { key: "Thrust", value: `${formatNumber(rocket.thrust)} kN` }
      : null,
    rocket.is_reusable != null
      ? {
          key: "Reusable",
          value: rocket.is_reusable ? "Yes" : "Expendable",
        }
      : null,
  ].filter((row): row is { key: string; value: string } => row !== null);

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
        <StatusBadge
          active={rocket.is_active}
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
            <dl className="spec-table">
              {specs.map((spec) => (
                <div key={spec.key} className="spec-row">
                  <dt className="spec-key">{spec.key}</dt>
                  <dd className="spec-value">{spec.value}</dd>
                </div>
              ))}
            </dl>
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
        <ThreadLink
          mono={monogram(manufacturer.abbrev || manufacturer.name)}
          kind="Manufacturer"
          title={manufacturer.name}
          onClick={() => navigateTo("agency", manufacturer.id)}
        />
      )}

      <StatRow
        stats={[
          { label: "Total", value: launches.length },
          { label: "Upcoming", value: upcomingLaunches.length },
          { label: "Flown", value: pastLaunches.length },
        ]}
      />

      <EntityLaunches
        upcoming={upcomingLaunches}
        past={pastLaunches}
        total={launches.length}
        emptyText="This vehicle is in the database but no launch in the local copy references it."
      />
    </DetailLayout>
  );
}
