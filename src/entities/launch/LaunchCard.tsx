import type { Agency, Launch, Pad, Rocket } from "../../api/types";
import { formatDateParts } from "../../domain/format";
import { getLaunchChip } from "../../domain/launches/chip";
import { splitLaunchName } from "../../domain/launches/name";
import { Pressable } from "../../ui/Pressable";
import { StatusChip } from "./StatusChip";
import "./LaunchCard.css";

interface LaunchCardProps {
  launch: Launch;
  onClick: () => void;
  /** Related records, resolved by the caller from the store indexes. */
  rocket?: Rocket;
  agency?: Agency;
  pad?: Pad;
  selected?: boolean;
}

/** One manifest row: the date column, then mission, meta line and status. */
export function LaunchCard({
  launch,
  onClick,
  rocket,
  agency,
  pad,
  selected = false,
}: LaunchCardProps) {
  const { vehicle, mission } = splitLaunchName(launch.name);
  const date = formatDateParts(launch.net);
  // A pending status (TBD/TBC) means the feed has only fixed the month.
  const dateFixed = getLaunchChip(launch).variant !== "pending";

  const meta = [
    vehicle ?? (rocket ? rocket.full_name || rocket.name : null),
    agency ? agency.abbrev || agency.name : null,
    pad?.name,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <Pressable
      className={`launch-row${selected ? " selected" : ""}`}
      onPress={onClick}
      label={`Open launch ${launch.name}`}
    >
      {date ? (
        <div className="launch-row-date">
          <span className="launch-row-day">
            {dateFixed ? `${date.day} ${date.month}` : `NET ${date.month}`}
          </span>
          <span className="launch-row-sub">{date.year}</span>
          {dateFixed && <span className="launch-row-sub">{date.time}</span>}
        </div>
      ) : (
        <div className="launch-row-date undated">No date</div>
      )}

      <div className="launch-row-body">
        <h4 className="launch-row-title">{mission}</h4>
        {meta && <div className="launch-row-meta">{meta}</div>}
        <StatusChip launch={launch} />
      </div>
    </Pressable>
  );
}
