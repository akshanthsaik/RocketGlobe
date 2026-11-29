const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000/api";

const API_ORIGIN = new URL(API_BASE_URL).origin;
const ADMIN_TOKEN = import.meta.env.VITE_ADMIN_TOKEN?.trim();

function getAdminAuthHeaders(): HeadersInit {
  if (!ADMIN_TOKEN) {
    return {};
  }

  return { "X-Admin-Token": ADMIN_TOKEN };
}

/**
 * fetch() against an /admin/* endpoint with auth headers merged in. Returns
 * the raw Response rather than throwing on non-ok status - admin callers
 * (e.g. the sync trigger) need to branch on specific status codes like
 * 409/429 as meaningful responses, not exceptions.
 */
export async function adminFetch(
  path: string,
  init?: RequestInit,
): Promise<Response> {
  return fetch(`${API_ORIGIN}${path}`, {
    ...init,
    headers: { ...getAdminAuthHeaders(), ...init?.headers },
  });
}

// Types matching backend schemas
export interface Agency {
  id: number;
  ll2_id?: number | null;
  name: string;
  abbrev?: string | null;
  type?: string | null;
  country_code?: string | null;
  founding_year?: number | null;
  administrator?: string | null;
  description?: string | null;
  logo_url?: string | null;
  is_active: boolean;
}

export interface Pad {
  id: number;
  ll2_id?: number | null;
  name: string;
  latitude: number;
  longitude: number;
  country_code?: string | null;
  map_url?: string | null;
  total_launch_count: number;
}

export interface Rocket {
  id: number;
  ll2_id?: number | null;
  name: string;
  family?: string | null;
  variant?: string | null;
  full_name?: string | null;
  description?: string | null;
  length?: number | null;
  diameter?: number | null;
  leo_capacity?: number | null;
  gto_capacity?: number | null;
  launch_mass?: number | null;
  thrust?: number | null;
  is_reusable?: boolean | null;
  manufacturer_id?: number | null;
  is_active: boolean;
}

export interface Launch {
  id: number;
  ll2_id?: string | null;
  name: string;
  status?: string | null;
  net?: string | null;
  image_url?: string | null;
  pad_id?: number | null;
  rocket_id?: number | null;
  agency_id?: number | null;
  window_start?: string | null;
  window_end?: string | null;
  mission_name?: string | null;
  mission_description?: string | null;
  mission_type?: string | null;
  orbit?: string | null;
  webcast_live?: boolean | null;
  video_url?: string | null;
}

// Typed as readonly string[] (rather than inferred literal tuples via
// `as const`) so `.includes(launch.status)` accepts any string directly,
// without a cast at every call site.
/**
 * A single sync run, as reported by GET /admin/sync-status.
 *
 * The resources are synced in this order and each one becomes
 * `current_resource` while it runs — agencies first because pads, rockets and
 * launches all resolve foreign keys against agency rows.
 */
export const SYNC_STAGES = ["agencies", "pads", "rockets", "launches"] as const;

export type SyncStage = (typeof SYNC_STAGES)[number];

type SyncRunStatus =
  | "queued"
  | "running"
  | "success"
  | "partial"
  | "failed"
  | "blocked";

export interface SyncRun {
  run_id: string;
  status: SyncRunStatus | string;
  is_active: boolean;
  current_resource: string | null;
  progress_done: number | null;
  progress_total: number | null;
  /** Per-resource row counts, plus `_skipped` (string[]) and `_rate_limited`
   *  (resource -> seconds). Loosely typed because the worker owns its shape. */
  stats: Record<string, unknown> | null;
  message: string | null;
  error: string | null;
  started_at: string | null;
  updated_at: string | null;
  finished_at: string | null;
}

export interface SyncStatusResponse {
  status: string;
  is_sync_running: boolean;
  run: SyncRun | null;
  rate_limited_resources?: Record<string, number>;
  retry_after_seconds?: number | null;
}

export const LAUNCH_STATUS: {
  UPCOMING: readonly string[];
  DECIDED: readonly string[];
  PREVIOUS: readonly string[];
} = {
  UPCOMING: ["TBD", "TBC", "On Hold", "To Be Confirmed", "To Be Determined"],
  DECIDED: ["Go for Launch", "Go"],
  PREVIOUS: [
    "Success",
    "Failure",
    "Partial Failure",
    "Success (Partial Failure)",
  ],
};

interface PageParams {
  skip: number;
  limit: number;
}

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { method: "GET" });
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(
      `API Error ${response.status}: ${errorText || response.statusText}`,
    );
  }
  return (await response.json()) as T;
}

function getPage<T>(collection: string, { skip, limit }: PageParams) {
  const query = new URLSearchParams({
    skip: String(skip),
    limit: String(limit),
  });
  return getJson<T[]>(`${API_BASE_URL}/${collection}/?${query}`);
}

export const api = {
  getLaunches: (page: PageParams) => getPage<Launch>("launches", page),
  getPads: (page: PageParams) => getPage<Pad>("pads", page),
  getAgencies: (page: PageParams) => getPage<Agency>("agencies", page),
  getRockets: (page: PageParams) => getPage<Rocket>("rockets", page),
};
