import { useEffect, useRef } from "react";
import {
  formatDownloadProgress,
  progressFraction,
  type DownloadProgress,
} from "./progress";
import { useUpdateCheck, type UpdatePhase } from "./useUpdateCheck";
import "./UpdateDialog.css";

/** Asks at startup whether to install an available update. Renders nothing otherwise. */
export function UpdateDialog() {
  const { update, phase, progress, installNow, later } = useUpdateCheck();
  if (!update) return null;

  return (
    <UpdatePrompt
      version={update.version}
      notes={update.body?.trim() ?? ""}
      phase={phase}
      progress={progress}
      onInstall={installNow}
      onLater={later}
    />
  );
}

interface UpdatePromptProps {
  version: string;
  notes: string;
  phase: UpdatePhase;
  progress: DownloadProgress;
  onInstall: () => void;
  onLater: () => void;
}

function UpdatePrompt({
  version,
  notes,
  phase,
  progress,
  onInstall,
  onLater,
}: UpdatePromptProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const installRef = useRef<HTMLButtonElement>(null);
  const busy = phase !== "available";

  useEffect(() => {
    const previous =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    installRef.current?.focus();
    return () => previous?.focus();
  }, []);

  // Disabling the focused button would drop focus to <body>, outside the dialog.
  useEffect(() => {
    if (busy) dialogRef.current?.focus();
  }, [busy]);

  // Listens on the document so Esc and the Tab trap still work after a click on the scrim.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        if (!busy) onLater();
        return;
      }
      if (event.key !== "Tab") return;

      const dialog = dialogRef.current;
      const buttons = dialog
        ? Array.from(
            dialog.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"),
          )
        : [];
      if (buttons.length === 0) {
        event.preventDefault();
        dialog?.focus();
        return;
      }
      const first = buttons[0];
      const last = buttons[buttons.length - 1];
      const active = document.activeElement;
      const inside = active instanceof Node && dialog?.contains(active);
      if (event.shiftKey && (active === first || !inside)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !inside)) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [busy, onLater]);

  return (
    <div className="update-scrim">
      <div
        ref={dialogRef}
        className="update-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="update-dialog-title"
        aria-describedby="update-dialog-text"
        tabIndex={-1}
      >
        <h2 id="update-dialog-title" className="update-title">
          RocketGlobe {version} is available
        </h2>
        <p id="update-dialog-text" className="update-text">
          Installing restarts the app. Your local data is kept.
        </p>

        {notes && <p className="update-notes">{notes}</p>}

        {busy && <UpdateProgress phase={phase} progress={progress} />}

        <div className="update-actions">
          <button
            ref={installRef}
            type="button"
            className="update-button update-button-primary"
            onClick={onInstall}
            disabled={busy}
          >
            Install now
          </button>
          <button
            type="button"
            className="update-button"
            onClick={onLater}
            disabled={busy}
          >
            Later
          </button>
        </div>
      </div>
    </div>
  );
}

function UpdateProgress({
  phase,
  progress,
}: {
  phase: UpdatePhase;
  progress: DownloadProgress;
}) {
  const installing = phase === "installing";
  const fraction = installing ? 1 : progressFraction(progress);
  const label = installing
    ? "Starting the installer"
    : `Downloading, ${formatDownloadProgress(progress)}`;

  return (
    <div className="update-progress">
      <div
        className={`update-progress-track${fraction === null ? " indeterminate" : ""}`}
        role="progressbar"
        aria-label="Update download"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={
          fraction === null ? undefined : Math.round(fraction * 100)
        }
        aria-valuetext={label}
      >
        <div
          className="update-progress-fill"
          style={
            fraction === null ? undefined : { width: `${fraction * 100}%` }
          }
        />
      </div>
      <p className="update-progress-label" aria-live="polite">
        {label}
      </p>
    </div>
  );
}
