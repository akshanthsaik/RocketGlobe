/** Response shapes of the backend's read API (`backend/app/schemas`). */

export interface Agency {
  id: number;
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
  name: string;
  latitude: number;
  longitude: number;
  country_code?: string | null;
  map_url?: string | null;
  total_launch_count: number;
}

export interface Rocket {
  id: number;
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
  name: string;
  /** LL2 display name, e.g. "Launch Successful". */
  status?: string | null;
  /** LL2 abbreviation, e.g. "Success" or "TBD": the stable identifier. */
  status_abbrev?: string | null;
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

/**
 * The order the backend syncs resources in. Launches go first: they are what
 * changes, and they carry the pads, rocket configs and agencies they reference.
 */
export const SYNC_STAGES = ["launches", "agencies", "pads", "rockets"] as const;

export type SyncStage = (typeof SYNC_STAGES)[number];

export interface SyncRun {
  run_id: string;
  /** "queued", "running", "success", "partial", "failed" or "blocked". */
  status: string;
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
  /** When the last run that fetched data finished; null before the first sync. */
  last_synced_at?: string | null;
}

/** Launch columns that reference another entity. */
export type LaunchForeignKey = "pad_id" | "rocket_id" | "agency_id";
