export const AUTO_SYNC_MAX_AGE_MS = 6 * 60 * 60 * 1000;

/** Whether data last synced at `lastSyncedAt` is stale enough to sync again. */
export function isSyncDue(
  lastSyncedAt: string | null,
  nowMs: number,
  maxAgeMs: number = AUTO_SYNC_MAX_AGE_MS,
): boolean {
  if (lastSyncedAt === null) return true;
  const syncedMs = new Date(lastSyncedAt).getTime();
  if (Number.isNaN(syncedMs)) return true;
  // A future timestamp (clock skew) reads as negative age, so as fresh.
  return nowMs - syncedMs > maxAgeMs;
}
