import { useAppStore } from "../../../store";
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
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            aria-hidden="true"
          >
            <path d="M3 18V9" />
            <path d="M9 18V5" />
            <path d="M15 18v-7" />
            <path d="M21 18v-4" />
          </svg>
          <span className="globe-control-label">
            {timelineEnabled ? "Hide timeline" : "Play history"}
          </span>
        </button>
      )}

      <button
        type="button"
        className="globe-control"
        onClick={onResetView}
        title="Back to the whole-Earth view"
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18" />
          <path d="M12 3a14 14 0 0 0 0 18a14 14 0 0 0 0-18" />
        </svg>
        <span className="globe-control-label">Reset view</span>
      </button>
    </div>
  );
}
