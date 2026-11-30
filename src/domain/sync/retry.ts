import { SYNC_STAGES } from "../../api/types";

/** "45s", "3 min", "2 hr": always rounded up, never optimistic. */
export function formatWait(seconds: number): string {
  if (seconds < 60) return `${Math.ceil(seconds)}s`;
  const minutes = Math.ceil(seconds / 60);
  return minutes < 60 ? `${minutes} min` : `${Math.ceil(minutes / 60)} hr`;
}

export function toPositiveSeconds(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return null;
  }
  return Math.ceil(value);
}

/** The longest wait recorded under a run's `stats._rate_limited`. */
export function getRetrySecondsFromStats(stats: unknown): number | null {
  if (!stats || typeof stats !== "object") return null;

  const rateLimited = (stats as { _rate_limited?: unknown })._rate_limited;
  if (!rateLimited || typeof rateLimited !== "object") return null;

  let maxSeconds = 0;
  for (const value of Object.values(rateLimited as Record<string, unknown>)) {
    const seconds = toPositiveSeconds(value);
    if (seconds && seconds > maxSeconds) maxSeconds = seconds;
  }
  return maxSeconds > 0 ? maxSeconds : null;
}

/** Reads the "(123s)" the backend puts in rate-limit messages. */
export function parseRetrySecondsFromReason(reason: string): number | null {
  const match = reason.match(/\((\d+(?:\.\d+)?)s\)/i);
  if (!match) return null;

  const value = Number(match[1]);
  return Number.isFinite(value) && value > 0 ? Math.ceil(value) : null;
}

/** One line describing what a finished run actually did. */
export function summarizeSyncStats(stats: unknown): string {
  if (!stats || typeof stats !== "object") return "Data refreshed.";

  const record = stats as Record<string, unknown>;
  const counted = SYNC_STAGES.map((stage): [string, number] => [
    stage,
    Number(record[stage]) || 0,
  ]).filter(([, count]) => count > 0);

  if (counted.length > 0) {
    return `Synced ${counted.map(([label, count]) => `${count} ${label}`).join(", ")}.`;
  }

  const rateLimited =
    record._rate_limited && typeof record._rate_limited === "object"
      ? Object.keys(record._rate_limited as Record<string, unknown>)
      : [];
  if (rateLimited.length > 0) {
    return "Already up to date - LL2 rate limit reached before checking further.";
  }

  const skipped = Array.isArray(record._skipped) ? record._skipped : [];
  if (skipped.length > 0) {
    return "Already up to date, nothing new from LL2.";
  }

  return "Data refreshed.";
}
