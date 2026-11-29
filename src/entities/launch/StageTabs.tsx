import { useMemo } from "react";
import { getStageCounts, type LaunchStage } from "../../domain/launches/stages";
import { useAppStore } from "../../store";
import "./StageTabs.css";

const STAGES: { id: LaunchStage; label: string; gloss: string }[] = [
  { id: "upcoming", label: "Upcoming", gloss: "Maybe" },
  { id: "decided", label: "Decided", gloss: "Confirmed" },
  { id: "previous", label: "Previous", gloss: "Done" },
];

export function StageTabs() {
  const launches = useAppStore((s) => s.launches);
  const stage = useAppStore((s) => s.launchStage);
  const setLaunchStage = useAppStore((s) => s.setLaunchStage);
  const counts = useMemo(() => getStageCounts(launches), [launches]);

  return (
    <div className="tab-strip" role="tablist" aria-label="Launch stage">
      {STAGES.map((tab) => (
        <button
          key={tab.id}
          className={`tab-strip-btn ${stage === tab.id ? "active" : ""}`}
          type="button"
          role="tab"
          aria-selected={stage === tab.id}
          onClick={() => setLaunchStage(tab.id)}
        >
          <span className="tab-strip-gloss">{tab.gloss}</span>
          <span className="tab-strip-line">
            <span className="tab-strip-label">{tab.label}</span>
            <span className="tab-strip-count">{counts[tab.id]}</span>
          </span>
        </button>
      ))}
    </div>
  );
}
