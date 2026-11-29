import { adminFetch } from "./http";

export function startSync() {
  return adminFetch("/admin/sync", { method: "POST" });
}

/** Lightweight status skips the server's row counts, so it is cheap to poll. */
export function getSyncStatus(runId: string | null) {
  const query = new URLSearchParams({ lightweight: "true" });
  if (runId) query.set("run_id", runId);
  return adminFetch(`/admin/sync-status?${query}`);
}
