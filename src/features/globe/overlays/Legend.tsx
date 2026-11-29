import type { GlobeMode } from "../../../entities/kinds";
import { AGENCY_COUNTRY_TIERS, PAD_TIERS } from "../padTiers";
import { PALETTE } from "../palette";
import "./Legend.css";

interface LegendProps {
  mode: GlobeMode;
}

export function Legend({ mode }: LegendProps) {
  // Rockets mode shades nothing by a scale.
  if (mode === "rockets") return null;

  if (mode === "agencies") {
    return (
      <div className="globe-legend">
        <div className="legend-title">Agencies headquartered, by country</div>
        <div className="legend-items">
          {AGENCY_COUNTRY_TIERS.map((tier) => (
            <div key={tier.label} className="legend-item">
              <span
                className="legend-swatch"
                style={{
                  width: "14px",
                  height: "14px",
                  background: tier.fill,
                  borderColor: tier.fill,
                }}
              />
              <span className="legend-label">{tier.label}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="globe-legend">
      <div className="legend-title">Pad activity: lifetime launches</div>
      <div className="legend-items">
        {PAD_TIERS.map((tier) => (
          <div key={tier.label} className="legend-item">
            {/* Swatches use each tier's real marker size. */}
            <span
              className="legend-swatch"
              style={{
                width: `${tier.size}px`,
                height: `${tier.size}px`,
                background: tier.fill ?? "transparent",
                borderColor: tier.fill ?? PALETTE.outlineUnfilled,
              }}
            />
            <span className="legend-label">{tier.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
