import { adminFetch } from "./http";

export function startSync() {
  return adminFetch("/admin/sync", { method: "POST" });
}

export function getSyncStatus(runId: string | null) {
  const query = runId ? `?${new URLSearchParams({ run_id: runId })}` : "";
  return adminFetch(`/admin/sync-status${query}`);
}
