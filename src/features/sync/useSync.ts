import { useEffect, useRef, useState } from "react";
import { getSyncStatus, startSync } from "../../api/sync";
import type { SyncRun, SyncStatusResponse } from "../../api/types";
import {
  formatWait,
  getRetrySecondsFromStats,
  parseRetrySecondsFromReason,
  summarizeSyncStats,
  toPositiveSeconds,
} from "../../domain/sync/retry";
import { useNow } from "../../hooks/useNow";
import { useAppStore } from "../../store";

interface SyncFeedback {
  type: "info" | "success" | "error";
  message: string;
}

const POLL_INTERVAL_MS = 3000;
/** Sixty minutes of polling. */
const MAX_POLLS = 1200;
/** Consecutive failed polls tolerated before tracking is abandoned. */
const MAX_FAILED_POLLS = 3;

/**
 * Starts a backend sync, polls its run until it ends, and tracks the LL2
 * cooldown it reports. The run happens in a backend subprocess; nothing here
 * waits on it synchronously.
 */
export function useSync() {
  const fetchAllData = useAppStore((s) => s.fetchAllData);
  const lastRefresh = useAppStore((s) => s.lastRefresh);
  // undefined until the backend has answered; null means it has never synced.
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null | undefined>();
  const [isSyncing, setIsSyncing] = useState(false);
  const [run, setRun] = useState<SyncRun | null>(null);
  const [cooldownUntilMs, setCooldownUntilMs] = useState(0);
  const [feedback, setFeedback] = useState<SyncFeedback | null>(null);
  const nowMs = useNow(1000);

  const feedbackTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // The polling run's timer; replaced or cleared to cancel it, even mid-request.
  const pollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // An automatic run reports nothing: its progress strip and the "Synced"
  // label are enough, and an offline app must not raise a banner every hour.
  const quietRun = useRef(false);

  const cooldownSeconds = Math.max(
    0,
    Math.ceil((cooldownUntilMs - nowMs) / 1000),
  );
  const isCoolingDown = cooldownSeconds > 0;

  const notify = (
    type: SyncFeedback["type"],
    message: string,
    hideMs = 8000,
  ) => {
    if (quietRun.current) return;
    clearTimeout(feedbackTimer.current);
    setFeedback({ type, message });
    feedbackTimer.current = setTimeout(() => setFeedback(null), hideMs);
  };

  const startCooldown = (seconds: number) =>
    setCooldownUntilMs(Date.now() + seconds * 1000);

  const stopPolling = (failure?: string) => {
    if (pollTimer.current) clearTimeout(pollTimer.current);
    pollTimer.current = null;
    if (failure === undefined) return;
    setIsSyncing(false);
    console.error(failure);
    notify("error", failure, 10000);
  };

  useEffect(
    () => () => {
      clearTimeout(feedbackTimer.current);
      if (pollTimer.current) clearTimeout(pollTimer.current);
    },
    [],
  );

  // Read once data has loaded, when the backend is known to be up, and again
  // after every reload, which is how a finished sync ends.
  useEffect(() => {
    if (!lastRefresh) return;
    let cancelled = false;
    getSyncStatus(null)
      .then((response) => (response.ok ? response.json() : null))
      .then((data: SyncStatusResponse | null) => {
        if (!cancelled && data && typeof data === "object") {
          setLastSyncedAt(data.last_synced_at ?? null);
        }
      })
      .catch((error) => console.error("Failed to read last sync time", error));
    return () => {
      cancelled = true;
    };
  }, [lastRefresh]);

  const finishRun = async (data: SyncStatusResponse) => {
    stopPolling();
    setIsSyncing(false);
    if (data.last_synced_at) setLastSyncedAt(data.last_synced_at);

    const status = data.run?.status;
    const summary = summarizeSyncStats(data.run?.stats);
    const retrySeconds =
      toPositiveSeconds(data.retry_after_seconds) ??
      getRetrySecondsFromStats(data.run?.stats) ??
      parseRetrySecondsFromReason(String(data.run?.error || ""));

    if (retrySeconds) {
      startCooldown(retrySeconds);
      await fetchAllData();
      notify(
        "info",
        `${summary} Try sync again in about ${formatWait(retrySeconds)}.`,
        12000,
      );
    } else if (
      status === "success" ||
      status === "partial" ||
      status === undefined
    ) {
      await fetchAllData();
      notify(status === "partial" ? "info" : "success", summary);
    } else {
      const reason = data.run?.error || data.run?.message || status;
      console.error("Background sync ended without success", reason);
      notify("error", `Sync failed: ${reason}`, 12000);
    }
  };

  const pollRun = (runId: string | null) => {
    let polls = 0;
    let failedPolls = 0;

    // Chained, not an interval, so a slow reply never overlaps the next poll.
    const pollOnce = async () => {
      const handle = pollTimer.current;
      if (++polls > MAX_POLLS)
        return stopPolling("Sync status polling timed out.");

      let data: SyncStatusResponse;
      try {
        const response = await getSyncStatus(runId);
        if (!response.ok)
          throw new Error(`Status check failed: ${response.status}`);
        data = await response.json();
        if (!data || typeof data !== "object")
          throw new Error("Malformed sync status response");
      } catch (error) {
        if (pollTimer.current !== handle) return;
        console.error("Failed while polling sync status", error);
        if (++failedPolls >= MAX_FAILED_POLLS)
          return stopPolling("Failed to poll sync status.");
        pollTimer.current = setTimeout(pollOnce, POLL_INTERVAL_MS);
        return;
      }

      if (pollTimer.current !== handle) return;
      failedPolls = 0;
      setRun(data.run ?? null);
      if (data.is_sync_running)
        pollTimer.current = setTimeout(pollOnce, POLL_INTERVAL_MS);
      else await finishRun(data);
    };

    pollTimer.current = setTimeout(pollOnce, POLL_INTERVAL_MS);
  };

  const sync = async ({ quiet = false }: { quiet?: boolean } = {}) => {
    quietRun.current = quiet;
    if (isCoolingDown) {
      notify(
        "info",
        `LL2 rate limit active. Try sync again in about ${formatWait(cooldownSeconds)}.`,
        6000,
      );
      return;
    }

    try {
      stopPolling();
      const response = await startSync();
      // A body reads only once; the raw text is the fallback error message.
      const bodyText = await response.text().catch(() => "");
      const payload = parseJsonObject(bodyText);
      // Drop the previous run so its stages do not flash before the first poll.
      setRun(null);

      // The backend answers 202 (started), 409 (already running), 429 or 500.
      if (response.status === 202 || response.status === 409) {
        notify(
          "info",
          response.status === 202
            ? "Sync started. This may take a few minutes."
            : "Sync already running. Tracking current run.",
          7000,
        );
        setIsSyncing(true);
        const runId =
          typeof payload.run_id === "string" && payload.run_id
            ? payload.run_id
            : null;
        pollRun(runId);
      } else if (response.status === 429) {
        const retrySeconds =
          toPositiveSeconds(payload.retry_after_seconds) ??
          parseRetrySecondsFromReason(String(payload.message || ""));
        if (retrySeconds) startCooldown(retrySeconds);
        notify(
          retrySeconds ? "info" : "error",
          retrySeconds
            ? `LL2 rate limit active. Try sync again in about ${formatWait(retrySeconds)}.`
            : "Sync is temporarily rate-limited.",
          10000,
        );
      } else {
        const errorText =
          typeof payload.detail === "string" ? payload.detail : bodyText;
        console.error(
          `Failed to trigger sync: ${errorText || response.status}`,
        );
        notify(
          "error",
          `Failed to start sync: ${errorText || response.status}`,
          10000,
        );
      }
    } catch (error) {
      console.error("Failed to trigger sync", error);
      stopPolling();
      setIsSyncing(false);
      notify("error", "Failed to trigger sync.", 10000);
    }
  };

  return {
    sync,
    isSyncing,
    run,
    feedback,
    isCoolingDown,
    cooldownSeconds,
    lastSyncedAt,
    nowMs,
  };
}

function parseJsonObject(text: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}
