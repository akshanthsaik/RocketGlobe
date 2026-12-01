import { isSyncDue } from "../../domain/sync/schedule";

export interface AutoSyncInput {
  /** undefined until the backend has been asked; null means never synced. */
  lastSyncedAt: string | null | undefined;
  isSyncing: boolean;
  isCoolingDown: boolean;
  /** Dev builds never spend the real LL2 quota on their own. */
  isDev: boolean;
  nowMs: number;
}

export function shouldAutoSync({
  lastSyncedAt,
  isSyncing,
  isCoolingDown,
  isDev,
  nowMs,
}: AutoSyncInput): boolean {
  if (isDev || isSyncing || isCoolingDown) return false;
  if (lastSyncedAt === undefined) return false;
  return isSyncDue(lastSyncedAt, nowMs);
}
