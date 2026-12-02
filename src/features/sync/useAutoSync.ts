import { useEffect, useRef, useState } from "react";
import { useNow } from "../../hooks/useNow";
import { whenUpdateCheckSettled } from "../update/updateGate";
import { shouldAutoSync } from "./autoSync";
import type { SyncController } from "./syncContext";

const RECHECK_INTERVAL_MS = 30 * 60 * 1000;

/**
 * Starts a quiet sync when data is stale: once the update check has settled,
 * whenever the last sync time is read, and every 30 minutes after.
 */
export function useAutoSync(controller: SyncController): void {
  const [updateSettled, setUpdateSettled] = useState(false);
  const tickMs = useNow(RECHECK_INTERVAL_MS);

  // Read through a ref so a run ending or a cooldown expiring is not itself a
  // trigger: a failed run would otherwise retry straight away.
  const latest = useRef(controller);
  const lastAttemptMs = useRef<number | null>(null);
  useEffect(() => {
    latest.current = controller;
  });

  useEffect(() => {
    let cancelled = false;
    whenUpdateCheckSettled().then(() => {
      if (!cancelled) setUpdateSettled(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const { lastSyncedAt } = controller;
  useEffect(() => {
    if (!updateSettled) return;
    const { sync, isSyncing, isCoolingDown } = latest.current;
    const nowMs = Date.now();
    const due = shouldAutoSync({
      lastSyncedAt,
      lastAttemptMs: lastAttemptMs.current,
      isSyncing,
      isCoolingDown,
      isDev: import.meta.env.DEV,
      nowMs,
    });
    if (!due) return;
    lastAttemptMs.current = nowMs;
    void sync({ quiet: true });
  }, [updateSettled, lastSyncedAt, tickMs]);
}
