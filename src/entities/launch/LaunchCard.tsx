import type { Agency, Launch, Pad, Rocket } from "../../api/types";
import { formatDateParts } from "../../domain/format";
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

export function LaunchCard({
  launch,
  onClick,
  rocket,
  agency,
  pad,
  selected = false,
}: LaunchCardProps) {
  const dateParts = formatDateParts(launch.net);

  // An empty meta line collapses rather than leaving a blank band.
  const meta = [
    rocket ? { key: "rocket", value: rocket.full_name || rocket.name } : null,
    agency ? { key: "agency", value: agency.abbrev || agency.name } : null,
    pad ? { key: "pad", value: pad.name } : null,
  ].filter((entry): entry is { key: string; value: string } => entry !== null);

  return (
    <Pressable
      className={`launch-card ${selected ? "selected" : ""}`}
      onPress={onClick}
      label={`Open launch ${launch.name}`}
    >
      <div className="launch-card-header">
        <div className="launch-card-heading">
          <h4 className="launch-card-title">{launch.name}</h4>
          {launch.mission_name && launch.mission_name !== launch.name && (
            <div className="launch-card-mission">{launch.mission_name}</div>
          )}
        </div>
        <StatusChip status={launch.status} />
      </div>

      {meta.length > 0 && (
        <div className="launch-card-meta">
          {meta.map((entry) => (
            <span
              key={entry.key}
              className={`launch-card-meta-item meta-${entry.key}`}
            >
              {entry.value}
            </span>
          ))}
        </div>
      )}

      <div className="launch-card-date">
        <span className="launch-card-date-main">{dateParts.date}</span>
        {dateParts.time && (
          <span className="launch-card-date-sub">{dateParts.time}</span>
        )}
      </div>
    </Pressable>
  );
}
