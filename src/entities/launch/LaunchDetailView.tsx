import type { Launch } from "../../api/types";
import {
  formatCoordinates,
  formatDate,
  formatDateParts,
} from "../../domain/format";
import { getCountryLabel } from "../../domain/geo/countries";
import { isDateFixed } from "../../domain/launches/chip";
import { splitLaunchName } from "../../domain/launches/name";
import { DetailLayout } from "../../features/sidebar/detail/DetailLayout";
import { FactList } from "../../features/sidebar/detail/FactList";
import { presentFacts } from "../../features/sidebar/detail/facts";
import { RelatedLink } from "../../features/sidebar/detail/RelatedLink";
import { ViewSection } from "../../features/sidebar/detail/ViewSection";
import { useAppStore } from "../../store";
import { useLaunchRecords } from "../../store/selectors";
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
  const navigateTo = useAppStore((s) => s.navigateTo);
  const { pad, rocket, agency } = useLaunchRecords(launch);

  const { vehicle, mission } = splitLaunchName(launch.name);
  const date = formatDateParts(launch.net);
  const dateFixed = isDateFixed(launch);
  const windowNote = describeWindow(launch);

  const missionFacts = presentFacts([
    ["Mission", launch.mission_name !== mission && launch.mission_name],
    ["Type", launch.mission_type],
    ["Orbit", launch.orbit],
    [
      "Webcast",
      launch.webcast_live != null &&
        (launch.webcast_live ? "Live" : "Not live"),
    ],
  ]);

  return (
    <DetailLayout title="Launch">
      {launch.image_url && (
        <div className="view-hero">
          <img src={launch.image_url} alt="" />
        </div>
      )}

      <div className="view-lede">
        <h3 className="view-name">{mission}</h3>
        <StatusChip launch={launch} large />
      </div>
      {/* Related names the rocket when its record is on hand. */}
      {vehicle && !rocket && <p className="view-sub">{vehicle}</p>}

      {/* "NET" is the feed's jargon, so the label spells it out. */}
      <div className="view-block">
        {date ? (
          <>
            <div className="view-kicker">No earlier than</div>
            <div className="view-numeral">
              {dateFixed
                ? `${date.day} ${date.month} ${date.year}`
                : `${date.month} ${date.year}`}
            </div>
            {dateFixed && (
              <div className="net-note">{date.time} local time</div>
            )}
          </>
        ) : (
          <div className="view-numeral">No date</div>
        )}
        {windowNote && <div className="net-note">{windowNote}</div>}
      </div>

      {missionFacts.length > 0 && (
        <section className="view-block">
          <div className="view-kicker">Mission</div>
          <FactList facts={missionFacts} />
          {launch.mission_description && (
            <p className="view-prose">{launch.mission_description}</p>
          )}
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

      {(rocket || agency || pad) && (
        <ViewSection title="Related">
          {rocket && (
            <RelatedLink
              kind="Rocket"
              title={rocket.full_name || rocket.name}
              meta={[rocket.family, rocket.variant].filter(Boolean).join(" · ")}
              onClick={() => navigateTo("rocket", rocket.id)}
            />
          )}
          {agency && (
            <RelatedLink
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
            <RelatedLink
              kind="Launch pad"
              title={pad.name}
              meta={formatCoordinates(pad.latitude, pad.longitude)}
              onClick={() => navigateTo("pad", pad.id)}
            />
          )}
        </ViewSection>
      )}
    </DetailLayout>
  );
}
