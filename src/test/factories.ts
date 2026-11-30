import type {
  Agency,
  Launch,
  Pad,
  Rocket,
  SyncRun,
  SyncStatusResponse,
} from "../api/types";

const DAY_MS = 1000 * 60 * 60 * 24;

/** An ISO timestamp `days` away from `from` (negative is the past). */
export const daysFromNow = (days: number, from: number = Date.now()) =>
  new Date(from + days * DAY_MS).toISOString();

export const FUTURE = daysFromNow(1);
export const PAST = daysFromNow(-1);

let nextId = 1000;
const freshId = () => (nextId += 1);

type WithId<T> = Partial<T> & { id?: number };

export function makeLaunch(overrides: WithId<Launch> = {}): Launch {
  const id = overrides.id ?? freshId();
  return { name: `Launch ${id}`, ...overrides, id };
}

export function makePad(overrides: WithId<Pad> = {}): Pad {
  const id = overrides.id ?? freshId();
  return {
    name: `Pad ${id}`,
    latitude: 0,
    longitude: 0,
    total_launch_count: 0,
    ...overrides,
    id,
  };
}

export function makeAgency(overrides: WithId<Agency> = {}): Agency {
  const id = overrides.id ?? freshId();
  return { name: `Agency ${id}`, is_active: true, ...overrides, id };
}

export function makeRocket(overrides: WithId<Rocket> = {}): Rocket {
  const id = overrides.id ?? freshId();
  return { name: `Rocket ${id}`, is_active: true, ...overrides, id };
}

/** `count` records with ids 1..count. */
export function makeMany<T>(
  count: number,
  make: (overrides: { id: number }) => T,
): T[] {
  return Array.from({ length: count }, (_, index) => make({ id: index + 1 }));
}

export function makeSyncRun(overrides: Partial<SyncRun> = {}): SyncRun {
  return {
    run_id: "run-1",
    status: "running",
    is_active: true,
    current_resource: null,
    progress_done: 0,
    progress_total: 4,
    stats: {},
    message: null,
    error: null,
    started_at: null,
    updated_at: null,
    finished_at: null,
    ...overrides,
  };
}

export function makeSyncStatus(
  overrides: Partial<SyncStatusResponse> = {},
): SyncStatusResponse {
  return {
    status: "ok",
    is_sync_running: false,
    run: null,
    ...overrides,
  };
}
