import type { DownloadEvent } from "@tauri-apps/plugin-updater";

export interface DownloadProgress {
  downloaded: number;
  /** Null when the server sent no Content-Length. */
  total: number | null;
}

export const NO_PROGRESS: DownloadProgress = { downloaded: 0, total: null };

const BYTES_PER_MB = 1024 * 1024;

export function applyDownloadEvent(
  progress: DownloadProgress,
  event: DownloadEvent,
): DownloadProgress {
  switch (event.event) {
    case "Started":
      return { downloaded: 0, total: event.data.contentLength || null };
    case "Progress":
      return {
        ...progress,
        downloaded: progress.downloaded + event.data.chunkLength,
      };
    case "Finished":
      return progress;
  }
}

/** 0 to 1, or null when the size is unknown and the bar should be indeterminate. */
export function progressFraction({
  downloaded,
  total,
}: DownloadProgress): number | null {
  if (total === null) return null;
  return Math.min(1, downloaded / total);
}

function toMegabytes(bytes: number): string {
  return (bytes / BYTES_PER_MB).toFixed(1);
}

export function formatDownloadProgress({
  downloaded,
  total,
}: DownloadProgress): string {
  if (total === null) return `${toMegabytes(downloaded)} MB downloaded`;
  return `${toMegabytes(Math.min(downloaded, total))} of ${toMegabytes(total)} MB`;
}
