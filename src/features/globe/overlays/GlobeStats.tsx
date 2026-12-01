import { ENTITY_ORDER, moduleFor } from "../../../entities/registry";
import { useAppStore } from "../../../store";
import "./GlobeStats.css";

/**
 * The active mode's total, floated over the globe it describes. Launches mode
 * shows nothing: the stage tabs already carry those counts.
 */
export function GlobeStats() {
  const globeMode = useAppStore((s) => s.globeMode);
  const padCount = useAppStore((s) => s.pads.length);
  const rocketCount = useAppStore((s) => s.rockets.length);
  const agencyCount = useAppStore((s) => s.agencies.length);

  const kind = ENTITY_ORDER.find((k) => moduleFor(k).mode === globeMode);
  if (!kind || kind === "launch") return null;

  const totals = { pad: padCount, rocket: rocketCount, agency: agencyCount };

  return (
    <div className="globe-stat">
      <span className="globe-stat-value">{totals[kind].toLocaleString()}</span>
      <span className="globe-stat-label">{moduleFor(kind).statLabel}</span>
    </div>
  );
}
