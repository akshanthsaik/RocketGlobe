import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { relaunch } from "@tauri-apps/plugin-process";
import { check, type Update } from "@tauri-apps/plugin-updater";
import {
  applyDownloadEvent,
  NO_PROGRESS,
  type DownloadProgress,
} from "./progress";
import { settleUpdateCheck } from "./updateGate";

export type UpdatePhase = "available" | "downloading" | "installing";

function closeUpdate(update: Update): void {
  update.close().catch((error) => {
    console.error("Failed to release the update resource", error);
  });
}

function relaunchAfterFailedInstall(): void {
  relaunch().catch((error) => {
    console.error("Relaunch after a failed update failed", error);
  });
}

/**
 * Checks for an update once at startup (release builds only). `update` is non-null while the
 * prompt should show.
 */
export function useUpdateCheck() {
  const [update, setUpdate] = useState<Update | null>(null);
  const [phase, setPhase] = useState<UpdatePhase>("available");
  const [progress, setProgress] = useState<DownloadProgress>(NO_PROGRESS);

  useEffect(() => {
    if (import.meta.env.DEV) return;
    let cancelled = false;

    (async () => {
      try {
        const found = await check();
        if (cancelled) {
          if (found) closeUpdate(found);
          return;
        }
        if (found) setUpdate(found);
        else settleUpdateCheck();
      } catch (error) {
        console.error("Update check failed", error);
        if (!cancelled) settleUpdateCheck();
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const dismiss = (current: Update) => {
    setUpdate(null);
    settleUpdateCheck();
    closeUpdate(current);
  };

  const later = () => {
    if (update && phase === "available") dismiss(update);
  };

  const installNow = async () => {
    if (!update || phase !== "available") return;
    setPhase("downloading");
    setProgress(NO_PROGRESS);

    try {
      await update.download((event) =>
        setProgress((current) => applyDownloadEvent(current, event)),
      );
    } catch (error) {
      console.error("Update download failed", error);
      setPhase("available");
      dismiss(update);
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
      relaunchAfterFailedInstall();
    }
  };

  return { update, phase, progress, installNow, later };
}
