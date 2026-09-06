// src/components/Globe/PadInsetView.tsx
import type { Launch, Pad } from "../../lib/api";
import type { YearBucket } from "../../store/launchStore";
import { formatCoordinates, getCountryLabel } from "../../lib/utils";
import { YearHistogram } from "../common/YearHistogram";
import { tierFor } from "./padTiers";
import "./PadInsetView.css";

interface PadInsetViewProps {
  pad?: Pad | null;
  launch?: Launch | null;
  /** This pad's launches per year, gap years included. Empty is fine. */
  history?: YearBucket[];
}

/**
 * Close-up card for a pad: where it is, how busy it has been, and what is
 * flying from it. A flat panel rather than a second WebGL context.
 *
 * The chart is that pad's launches per year, drawn with the same
 * `YearHistogram` as the Timeline scrubber. Its bars take the pad's colour from
 * the activity ramp in `padTiers.ts`, so a quiet pad and a busy pad look
 * different here as they do on the globe.
 */
export function PadInsetView({ pad, launch, history }: PadInsetViewProps) {
  if (!pad) return null;

  const tier = tierFor(pad.total_launch_count);
  const bars = history ?? [];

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

      {bars.length > 0 && (
        <div className="inset-history">
          <YearHistogram
            className="inset-history-bars"
            buckets={bars}
            fillFor={() => tier.fill ?? "var(--color-neutral-700)"}
          />
          <div className="inset-history-axis">
            <span>{bars[0].year}</span>
            <span>{bars[bars.length - 1].year}</span>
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
