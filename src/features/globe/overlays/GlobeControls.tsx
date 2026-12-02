import { useAppStore } from "../../../store";
import { Icon } from "../../../ui/Icon";
import "./GlobeControls.css";

interface GlobeControlsProps {
  /** Flies the camera back to the whole-Earth overview. */
  onResetView: () => void;
}

/** The globe controls, stacked top-right where Cesium toolbar would sit. */
export function GlobeControls({ onResetView }: GlobeControlsProps) {
  const globeMode = useAppStore((state) => state.globeMode);
  const timelineEnabled = useAppStore((state) => state.timelineEnabled);
  const setTimelineEnabled = useAppStore((state) => state.setTimelineEnabled);

  const timelineLabel = timelineEnabled ? "Hide timeline" : "Play history";

  return (
    <div className="globe-controls">
      {/* Only launches mode plots the history the scrubber walks. */}
      {globeMode === "launches" && (
        <button
          type="button"
          className={`globe-control ${timelineEnabled ? "active" : ""}`}
          onClick={() => setTimelineEnabled(!timelineEnabled)}
          aria-pressed={timelineEnabled}
          aria-label={timelineLabel}
        >
          <Icon name="history" size={14} weight="bold" aria-hidden="true" />
          <span className="globe-control-label">{timelineLabel}</span>
        </button>
      )}

      <button
        type="button"
        className="globe-control"
        onClick={onResetView}
        aria-label="Reset view"
      >
        <Icon name="globe" size={14} weight="bold" aria-hidden="true" />
        <span className="globe-control-label">Reset view</span>
      </button>
    </div>
  );
}
