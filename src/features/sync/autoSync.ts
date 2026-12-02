import { isSyncDue } from "../../domain/sync/schedule";

/** A failed automatic attempt (offline, say) is retried at most this often. */
export const AUTO_RETRY_MS = 60 * 60 * 1000;

export interface AutoSyncInput {
  /** undefined until the backend has been asked; null means never synced. */
  lastSyncedAt: string | null | undefined;
  /** When the last automatic attempt started, if there has been one. */
  lastAttemptMs: number | null;
  isSyncing: boolean;
  isCoolingDown: boolean;
  /** Dev builds never spend the real LL2 quota on their own. */
  isDev: boolean;
  nowMs: number;
}

export function shouldAutoSync(input: AutoSyncInput): boolean {
  const { lastSyncedAt, lastAttemptMs, nowMs } = input;
  if (input.isDev || input.isSyncing || input.isCoolingDown) return false;
  if (lastSyncedAt === undefined) return false;
  if (lastAttemptMs !== null && nowMs - lastAttemptMs < AUTO_RETRY_MS)
    return false;
  return isSyncDue(lastSyncedAt, nowMs);
}
