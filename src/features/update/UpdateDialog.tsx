import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { relaunch } from "@tauri-apps/plugin-process";
import { check, type Update } from "@tauri-apps/plugin-updater";
import {
  applyDownloadEvent,
  formatDownloadProgress,
  NO_PROGRESS,
  progressFraction,
} from "./progress";
import { settleUpdateCheck } from "./updateGate";
import "./UpdateDialog.css";

type UpdatePhase = "available" | "downloading" | "installing";

function closeUpdate(update: Update): void {
  update.close().catch((error) => {
    console.error("Failed to release the update resource", error);
  });
}

/** Checks for an update once at startup (release builds only) and asks whether to install it. */
export function UpdateDialog() {
  const [update, setUpdate] = useState<Update | null>(null);

  useEffect(() => {
    if (import.meta.env.DEV) return;
    let cancelled = false;

    check()
      .then((found) => {
        if (cancelled) {
          if (found) closeUpdate(found);
          return;
        }
        if (found) setUpdate(found);
        else settleUpdateCheck();
      })
      .catch((error) => {
        console.error("Update check failed", error);
        if (!cancelled) settleUpdateCheck();
      });

    return () => {
      cancelled = true;
    };
  }, []);

  if (!update) return null;
  return <UpdatePrompt update={update} onDismiss={() => setUpdate(null)} />;
}

interface UpdatePromptProps {
  update: Update;
  onDismiss: () => void;
}

function UpdatePrompt({ update, onDismiss }: UpdatePromptProps) {
  const [phase, setPhase] = useState<UpdatePhase>("available");
  const [progress, setProgress] = useState(NO_PROGRESS);
  const dialogRef = useRef<HTMLDivElement>(null);
  const installRef = useRef<HTMLButtonElement>(null);
  const laterRef = useRef<HTMLButtonElement>(null);
  const busy = phase !== "available";
  const notes = update.body?.trim();

  const installing = phase === "installing";
  const fraction = installing ? 1 : progressFraction(progress);
  const progressLabel = installing
    ? "Starting the installer"
    : `Downloading, ${formatDownloadProgress(progress)}`;

  const later = () => {
    onDismiss();
    settleUpdateCheck();
    closeUpdate(update);
  };

  const installNow = async () => {
    // Disabling the focused button would drop focus to <body>, outside the dialog.
    dialogRef.current?.focus();
    setPhase("downloading");
    try {
      await update.download((event) =>
        setProgress((current) => applyDownloadEvent(current, event)),
      );
    } catch (error) {
      console.error("Update download failed", error);
      later();
      return;
    }

    setPhase("installing");
    try {
      // The installer must replace run_backend.exe, so the backend has to be gone before it starts.
      await invoke("stop_backend");
      // On Windows install() exits the app and the installer relaunches it; relaunch() covers
      // a platform where install() returns.
      await update.install();
      await relaunch();
    } catch (error) {
      console.error("Update install failed", error);
      // The backend may already be stopped, so restart to get a working app back.
      relaunch().catch((relaunchError) => {
        console.error("Relaunch after a failed update failed", relaunchError);
      });
    }
  };

  useEffect(() => {
    const previous =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    installRef.current?.focus();
    return () => previous?.focus();
  }, []);

  // Listens on the document so Esc and the Tab trap still work after a click on the scrim.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        if (!busy) later();
        return;
      }
      if (event.key !== "Tab") return;
      event.preventDefault();
      if (busy) {
        dialogRef.current?.focus();
        return;
      }
      // Two buttons: each Tab visits the other, and focus from outside enters at the near end.
      const [start, next] = event.shiftKey
        ? [laterRef, installRef]
        : [installRef, laterRef];
      (document.activeElement === start.current
        ? next
        : start
      ).current?.focus();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  });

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
          RocketGlobe {update.version} is available
        </h2>
        <p id="update-dialog-text" className="update-text">
          Installing restarts the app. Your local data is kept.
        </p>

        {notes && <p className="update-notes">{notes}</p>}

        {busy && (
          <>
            <div
              className={`update-progress-track${fraction === null ? " indeterminate" : ""}`}
              role="progressbar"
              aria-label="Update download"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={
                fraction === null ? undefined : Math.round(fraction * 100)
              }
              aria-valuetext={progressLabel}
            >
              <div
                className="update-progress-fill"
                style={
                  fraction === null
                    ? undefined
                    : { width: `${fraction * 100}%` }
                }
              />
            </div>
            <p className="update-progress-label" aria-live="polite">
              {progressLabel}
            </p>
          </>
        )}

        <div className="update-actions">
          <button
            ref={installRef}
            type="button"
            className="update-button update-button-primary"
            onClick={installNow}
            disabled={busy}
          >
            Install now
          </button>
          <button
            ref={laterRef}
            type="button"
            className="update-button"
            onClick={later}
            disabled={busy}
          >
            Later
          </button>
        </div>
      </div>
    </div>
  );
}
