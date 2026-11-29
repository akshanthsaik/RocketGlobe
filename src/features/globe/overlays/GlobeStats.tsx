import { useMemo } from "react";
import { ENTITY_ORDER, moduleFor } from "../../../entities/registry";
import { getStageCounts } from "../../../domain/launches/stages";
import { useAppStore } from "../../../store";
import "./GlobeStats.css";

interface Stat {
  key: string;
  value: number;
  label: string;
}

/** Totals for the active mode, floated over the globe they describe. */
export function GlobeStats() {
  const globeMode = useAppStore((s) => s.globeMode);
  const launches = useAppStore((s) => s.launches);
  const pads = useAppStore((s) => s.pads);
  const rockets = useAppStore((s) => s.rockets);
  const agencies = useAppStore((s) => s.agencies);

  const stageCounts = useMemo(() => getStageCounts(launches), [launches]);

  const stats = useMemo<Stat[]>(() => {
    if (globeMode === "launches") {
      return [
        { key: "upcoming", value: stageCounts.upcoming, label: "Upcoming" },
        { key: "decided", value: stageCounts.decided, label: "Decided" },
        { key: "previous", value: stageCounts.previous, label: "Previous" },
      ];
    }

    const totals = {
      pad: pads.length,
      rocket: rockets.length,
      agency: agencies.length,
    };
    const kind = ENTITY_ORDER.find((k) => moduleFor(k).mode === globeMode);
    if (!kind || kind === "launch") return [];
    return [
      { key: kind, value: totals[kind], label: moduleFor(kind).statLabel },
    ];
  }, [globeMode, stageCounts, pads.length, rockets.length, agencies.length]);

  if (stats.length === 0) return null;

  return (
    <div className="globe-stats">
      {stats.map((stat) => (
        <div key={stat.key} className="globe-stat">
          <div className="globe-stat-label">{stat.label}</div>
          <div className="globe-stat-value">{stat.value.toLocaleString()}</div>
        </div>
      ))}
    </div>
  );
}
