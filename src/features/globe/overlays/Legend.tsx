import type { GlobeMode } from "../../../entities/kinds";
import { AGENCY_COUNTRY_TIERS, PAD_TIERS } from "../padTiers";
import { PALETTE } from "../palette";
import "./Legend.css";

interface LegendProps {
  mode: GlobeMode;
}

interface Swatch {
  label: string;
  size: number;
  fill: string | null;
}

/** Country fills are areas, not markers, so they share one swatch size. */
const COUNTRY_SWATCH_SIZE = 14;

export function Legend({ mode }: LegendProps) {
  // Rockets mode shades nothing by a scale.
  if (mode === "rockets") return null;

  const isAgencies = mode === "agencies";
  const swatches: Swatch[] = isAgencies
    ? AGENCY_COUNTRY_TIERS.map((tier) => ({
        label: tier.label,
        size: COUNTRY_SWATCH_SIZE,
        fill: tier.fill,
      }))
    : PAD_TIERS.map((tier) => ({
        label: tier.label,
        size: tier.size,
        fill: tier.fill,
      }));

  return (
    <div
      className="globe-legend"
      role="group"
      aria-label={isAgencies ? "Agencies per country" : "Launches per pad"}
    >
      {swatches.map((swatch) => (
        <span key={swatch.label} className="legend-item">
          {/* Pad swatches use each tier's real marker size. */}
          <span
            className="legend-swatch"
            style={{
              width: `${swatch.size}px`,
              height: `${swatch.size}px`,
              background: swatch.fill ?? "transparent",
              borderColor: swatch.fill ?? PALETTE.outlineUnfilled,
            }}
          />
          <span className="legend-label">{swatch.label}</span>
        </span>
      ))}
    </div>
  );
}
