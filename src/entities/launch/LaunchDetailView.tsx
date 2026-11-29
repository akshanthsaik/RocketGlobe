import type { Launch } from "../../api/types";
import { formatCoordinates, formatDate, monogram } from "../../domain/format";
import { getCountryLabel } from "../../domain/geo/countries";
import { DetailLayout } from "../../features/sidebar/detail/DetailLayout";
import { FactGrid } from "../../features/sidebar/detail/FactGrid";
import { presentFacts } from "../../features/sidebar/detail/facts";
import { useAppStore } from "../../store";
import { ThreadLink } from "../../ui/ThreadLink";
import "./LaunchDetail.css";
import { StatusChip } from "./StatusChip";

/** A two-sided window shows the slack; one bound alone is stated plainly. */
function describeWindow(launch: Launch): string | null {
  const { window_start: start, window_end: end } = launch;
  if (start && end) return `Window ${formatDate(start)} to ${formatDate(end)}`;
  if (start) return `Window opens ${formatDate(start)}`;
  if (end) return `Window closes ${formatDate(end)}`;
  return null;
}

export function LaunchDetailView({ item: launch }: { item: Launch }) {
  const padById = useAppStore((s) => s.padById);
  const rocketById = useAppStore((s) => s.rocketById);
  const agencyById = useAppStore((s) => s.agencyById);
  const navigateTo = useAppStore((s) => s.navigateTo);

  const pad = launch.pad_id != null ? padById.get(launch.pad_id) : undefined;
  const rocket =
    launch.rocket_id != null ? rocketById.get(launch.rocket_id) : undefined;
  const agency =
    launch.agency_id != null ? agencyById.get(launch.agency_id) : undefined;
  const windowNote = describeWindow(launch);

  const missionFacts = presentFacts([
    launch.mission_name ? { k: "Mission", v: launch.mission_name } : null,
    launch.mission_type ? { k: "Type", v: launch.mission_type } : null,
    launch.orbit ? { k: "Orbit", v: launch.orbit } : null,
    launch.webcast_live != null
      ? { k: "Webcast", v: launch.webcast_live ? "Live" : "Not live" }
      : null,
  ]);

  return (
    <DetailLayout title="Launch">
      {launch.image_url && (
        <div className="view-hero">
          <img src={launch.image_url} alt="" />
        </div>
      )}

      <div className="view-lede">
        <h3 className="view-name">{launch.name}</h3>
        <StatusChip status={launch.status} large />
      </div>

      {/* "NET" is the feed's jargon, so the label spells it out. */}
      <div className="net-block">
        <div className="net-kicker">Scheduled: no earlier than</div>
        <div className="net-stamp">{formatDate(launch.net)}</div>
        {windowNote && <div className="net-note">{windowNote}</div>}
      </div>

      {missionFacts.length > 0 && (
        <section className="view-block">
          <div className="view-kicker">Mission</div>
          <FactGrid facts={missionFacts} />
          {launch.mission_description && (
            <p className="view-prose">{launch.mission_description}</p>
          )}
        </section>
      )}

      {(rocket || agency || pad) && (
        <section className="view-block">
          <div className="view-kicker">Follow the thread</div>
          <div className="thread-list">
            {rocket && (
              <ThreadLink
                mono={monogram(rocket.name || "RK")}
                kind="Rocket"
                title={rocket.full_name || rocket.name}
                meta={[rocket.family, rocket.variant]
                  .filter(Boolean)
                  .join(" · ")}
                onClick={() => navigateTo("rocket", rocket.id)}
              />
            )}
            {agency && (
              <ThreadLink
                mono={monogram(agency.abbrev || agency.name)}
                kind="Agency"
                title={agency.name}
                meta={[
                  agency.country_code
                    ? getCountryLabel(agency.country_code)
                    : null,
                  agency.type,
                ]
                  .filter(Boolean)
                  .join(" · ")}
                onClick={() => navigateTo("agency", agency.id)}
              />
            )}
            {pad && (
              <ThreadLink
                mono="PD"
                kind="Launch pad"
                title={pad.name}
                meta={formatCoordinates(pad.latitude, pad.longitude)}
                onClick={() => navigateTo("pad", pad.id)}
              />
            )}
          </div>
        </section>
      )}

      {launch.video_url && (
        <a
          className="view-link"
          href={launch.video_url}
          target="_blank"
          rel="noreferrer"
        >
          Open the webcast
        </a>
      )}
    </DetailLayout>
  );
}
