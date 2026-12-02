import type { Launch, Pad } from "../../../api/types";
import { formatCoordinates } from "../../../domain/format";
import { getCountryLabel } from "../../../domain/geo/countries";
import type { YearBucket } from "../../../domain/launches/history";
import { YearHistogram } from "../../../ui/YearHistogram";
import { tierFor } from "../padTiers";
import "./PadInsetView.css";

interface PadFocusCardProps {
  padName: string;
  agencyName: string | null;
}

/** Shown during a flight, in the slot the inset takes on arrival. */
export function PadFocusCard({ padName, agencyName }: PadFocusCardProps) {
  return (
    <div className="pad-focus-card" role="status" aria-live="polite">
      <div className="inset-kicker">Focusing</div>
      <div className="inset-title">{padName}</div>
      {agencyName && <div className="pad-focus-agency">{agencyName}</div>}
    </div>
  );
}

interface PadInsetViewProps {
  pad: Pad | null | undefined;
  launch: Launch | null;
  /** This pad's launches per year, gap years included. Empty is fine. */
  history: YearBucket[];
}

/** Close-up card for a pad. Its yearly bars take the pad's activity-tier colour. */
export function PadInsetView({ pad, launch, history }: PadInsetViewProps) {
  if (!pad) return null;

  const tier = tierFor(pad.total_launch_count);

  return (
    <div className="pad-inset-view">
      <div className="inset-header">
        <div className="inset-kicker">
          {pad.country_code ? getCountryLabel(pad.country_code) : "Launch pad"}
        </div>
        <div className="inset-title">{pad.name}</div>
        <div className="inset-coords">
          {formatCoordinates(pad.latitude, pad.longitude)}
        </div>
      </div>

      {history.length > 0 && (
        <div className="inset-history">
          <YearHistogram
            className="inset-history-bars"
            buckets={history}
            fillFor={() => tier.fill ?? "var(--color-neutral-700)"}
          />
          <div className="inset-history-axis">
            <span>{history[0].year}</span>
            <span>{history[history.length - 1].year}</span>
          </div>
        </div>
      )}

      <div className="inset-activity">
        {pad.total_launch_count.toLocaleString()}{" "}
        {pad.total_launch_count === 1 ? "launch" : "launches"} · {tier.label}
      </div>

      {launch && <div className="inset-launch">{launch.name}</div>}
    </div>
  );
}
