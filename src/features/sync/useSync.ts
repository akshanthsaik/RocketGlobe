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
import { useAppStore } from "../../store";

type FeedbackType = "info" | "success" | "error";

interface SyncFeedback {
  type: FeedbackType;
  message: string;
}

const POLL_INTERVAL_MS = 3000;
/** Sixty minutes of polling. */
const MAX_POLLS = 1200;
/** Consecutive failed polls tolerated before tracking is abandoned. */
const MAX_FAILED_POLLS = 3;

export interface SyncOptions {
  /** An automatic sync: a rate-limit refusal only starts the cooldown, silently. */
  quiet?: boolean;
}

/** One run's polling; replaced or cleared to cancel it, even mid-request. */
interface PollHandle {
  timer: ReturnType<typeof setTimeout> | null;
}

/**
 * Starts a backend sync, polls its run until it ends, and tracks the LL2
 * cooldown it reports. The run happens in a backend subprocess; nothing here
 * waits on it synchronously.
 */
export function useSync() {
  const fetchAllData = useAppStore((s) => s.fetchAllData);
  const lastRefresh = useAppStore((s) => s.lastRefresh);
  // undefined until the backend has answered; null means it has never synced.
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null | undefined>(
    undefined,
  );

  const [isSyncing, setIsSyncing] = useState(false);
  const [run, setRun] = useState<SyncRun | null>(null);
  const [cooldownUntilMs, setCooldownUntilMs] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [feedback, setFeedback] = useState<SyncFeedback | null>(null);
  const feedbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activePoll = useRef<PollHandle | null>(null);

  const stopPolling = () => {
    if (activePoll.current?.timer) clearTimeout(activePoll.current.timer);
    activePoll.current = null;
  };

  const showFeedback = (
    type: FeedbackType,
    message: string,
    autoHideMs = 8000,
  ) => {
    if (feedbackTimer.current) {
      clearTimeout(feedbackTimer.current);
      feedbackTimer.current = null;
    }
    setFeedback({ type, message });
    if (autoHideMs > 0) {
      feedbackTimer.current = setTimeout(() => {
        setFeedback(null);
        feedbackTimer.current = null;
      }, autoHideMs);
    }
  };

  // Ticks the cooldown countdown.
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(
    () => () => {
      if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
      if (activePoll.current?.timer) clearTimeout(activePoll.current.timer);
      activePoll.current = null;
    },
    [],
  );

  const cooldownSeconds = cooldownUntilMs
    ? Math.max(0, Math.ceil((cooldownUntilMs - nowMs) / 1000))
    : 0;
  const isCoolingDown = cooldownSeconds > 0;

  const startCooldown = (seconds: number) =>
    setCooldownUntilMs(Date.now() + seconds * 1000);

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

    const status = data?.run?.status as string | undefined;
    const retrySeconds =
      toPositiveSeconds(data?.retry_after_seconds) ??
      getRetrySecondsFromStats(data?.run?.stats) ??
      parseRetrySecondsFromReason(String(data?.run?.error || ""));

    if (retrySeconds) {
      startCooldown(retrySeconds);
      await fetchAllData();
      showFeedback(
        "info",
        `${summarizeSyncStats(data?.run?.stats)} Try sync again in about ${formatWait(retrySeconds)}.`,
        12000,
      );
      return;
    }

    if (status === "success" || status === "partial" || status === undefined) {
      await fetchAllData();
      showFeedback(
        status === "partial" ? "info" : "success",
        summarizeSyncStats(data?.run?.stats),
        8000,
      );
      return;
    }

    const reason =
      data?.run?.error ||
      data?.run?.message ||
      status ||
      "Unknown sync failure";
    console.error("Background sync ended without success", reason);
    showFeedback("error", `Sync failed: ${reason}`, 12000);
  };

  const pollRun = (runId: string | null) => {
    const handle: PollHandle = { timer: null };
    activePoll.current = handle;
    let polls = 0;
    let failedPolls = 0;

    const isCancelled = () => activePoll.current !== handle;
    // Chained, not an interval, so a slow reply never overlaps the next poll.
    const scheduleNext = () => {
      handle.timer = setTimeout(pollOnce, POLL_INTERVAL_MS);
    };

    const pollOnce = async () => {
      handle.timer = null;
      polls += 1;
      if (polls > MAX_POLLS) {
        stopPolling();
        setIsSyncing(false);
        showFeedback("error", "Sync status polling timed out.", 10000);
        return;
      }

      let data: SyncStatusResponse;
      try {
        const response = await getSyncStatus(runId);
        if (!response.ok) {
          throw new Error(`Status check failed: ${response.status}`);
        }
        data = await response.json();
        if (!data || typeof data !== "object") {
          throw new Error("Malformed sync status response");
        }
      } catch (error) {
        if (isCancelled()) return;
        console.error("Failed while polling sync status", error);
        failedPolls += 1;
        if (failedPolls < MAX_FAILED_POLLS) {
          scheduleNext();
          return;
        }
        stopPolling();
        setIsSyncing(false);
        showFeedback("error", "Failed to poll sync status.", 10000);
        return;
      }

      if (isCancelled()) return;
      failedPolls = 0;
      setRun(data.run ?? null);
      if (data.is_sync_running) scheduleNext();
      else await finishRun(data);
    };

    scheduleNext();
  };

  const sync = async ({ quiet = false }: SyncOptions = {}) => {
    if (isCoolingDown) {
      if (quiet) return;
      showFeedback(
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

      if (response.status === 202 || response.status === 409) {
        showFeedback(
          "info",
          response.status === 202
            ? "Sync started. This may take a few minutes."
            : "Sync already running. Tracking current run.",
          7000,
        );
        setIsSyncing(true);
        const runId =
          typeof payload.run_id === "string" && payload.run_id.length > 0
            ? payload.run_id
            : null;
        pollRun(runId);
      } else if (response.ok) {
        await fetchAllData();
        showFeedback("success", "Sync request completed.", 6000);
      } else if (response.status === 429) {
        const retrySeconds =
          toPositiveSeconds(payload.retry_after_seconds) ??
          parseRetrySecondsFromReason(String(payload.message || ""));
        if (retrySeconds) startCooldown(retrySeconds);
        if (quiet) return;
        if (retrySeconds) {
          showFeedback(
            "info",
            `LL2 rate limit active. Try sync again in about ${formatWait(retrySeconds)}.`,
            10000,
          );
        } else {
          showFeedback("error", "Sync is temporarily rate-limited.", 8000);
        }
      } else {
        const errorText =
          typeof payload.detail === "string" ? payload.detail : bodyText;
        console.error(
          `Failed to trigger sync: ${errorText || response.status}`,
        );
        showFeedback(
          "error",
          `Failed to start sync: ${errorText || response.status}`,
          10000,
        );
      }
    } catch (error) {
      console.error("Failed to trigger sync", error);
      stopPolling();
      setIsSyncing(false);
      showFeedback("error", "Failed to trigger sync.", 10000);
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
