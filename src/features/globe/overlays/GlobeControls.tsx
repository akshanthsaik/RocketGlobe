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

  // Only launches mode plots the history the scrubber walks.
  const showTimelineToggle = globeMode === "launches";

  return (
    <div className="globe-controls">
      {showTimelineToggle && (
        <button
          type="button"
          className={`globe-control ${timelineEnabled ? "active" : ""}`}
          onClick={() => setTimelineEnabled(!timelineEnabled)}
          aria-pressed={timelineEnabled}
          aria-label={timelineEnabled ? "Hide timeline" : "Play history"}
        >
          <Icon name="history" size={14} weight="bold" aria-hidden="true" />
          <span className="globe-control-label">
            {timelineEnabled ? "Hide timeline" : "Play history"}
          </span>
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
