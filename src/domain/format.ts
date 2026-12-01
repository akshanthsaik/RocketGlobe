/** Long date and time with zone, e.g. "July 16, 1969 at 01:32 PM UTC". */
export function formatDate(dateString?: string | null): string {
  if (!dateString) return "TBD";

  try {
    const date = new Date(dateString);

    if (isNaN(date.getTime())) {
      return "Invalid Date";
    }

    return date.toLocaleString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZoneName: "short",
    });
  } catch {
    return "Invalid Date";
  }
}

/** Date and time as separate strings, for two-line card layouts. */
export function formatDateParts(dateString?: string | null): {
  date: string;
  time: string;
} {
  if (!dateString) return { date: "TBD", time: "" };

  try {
    const date = new Date(dateString);

    if (isNaN(date.getTime())) {
      return { date: "Invalid Date", time: "" };
    }

    const datePart = date.toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });

    const timePart = date.toLocaleTimeString("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      timeZoneName: "short",
    });

    return { date: datePart, time: timePart };
  } catch {
    return { date: "Invalid Date", time: "" };
  }
}

/** Date only, e.g. "Jul 16, 1969". */
export function formatDateShort(dateString?: string | null): string {
  if (!dateString) return "TBD";

  try {
    const date = new Date(dateString);

    if (isNaN(date.getTime())) {
      return "Invalid Date";
    }

    return date.toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  } catch {
    return "Invalid Date";
  }
}

export function formatCoordinates(
  lat?: number | null,
  lon?: number | null,
): string {
  if (lat === undefined || lat === null || lon === undefined || lon === null) {
    return "Unknown";
  }

  const latDir = lat >= 0 ? "N" : "S";
  const lonDir = lon >= 0 ? "E" : "W";
  const degree = "°";

  return `${Math.abs(lat).toFixed(4)}${degree} ${latDir}, ${Math.abs(lon).toFixed(4)}${degree} ${lonDir}`;
}

export function formatNumber(value: number): string {
  return value.toLocaleString("en-US", { maximumFractionDigits: 1 });
}

/** Two-letter uppercase badge text, e.g. "NA" for NASA. */
export function monogram(text: string): string {
  return text.slice(0, 2).toUpperCase();
}

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** "just now", "5 min ago", "3 h ago", "2 days ago", then the date itself. */
export function formatTimeAgo(iso: string, nowMs: number): string {
  const elapsed = nowMs - new Date(iso).getTime();
  if (Number.isNaN(elapsed)) return "Invalid Date";
  if (elapsed < MINUTE_MS) return "just now";
  if (elapsed < HOUR_MS) return `${Math.floor(elapsed / MINUTE_MS)} min ago`;
  if (elapsed < DAY_MS) return `${Math.floor(elapsed / HOUR_MS)} h ago`;
  const days = Math.floor(elapsed / DAY_MS);
  if (days < 7) return days === 1 ? "1 day ago" : `${days} days ago`;
  return formatDateShort(iso);
}

const MINUS = "−";

type CountdownUnit = [ms: number, label: string];
const COUNTDOWN_PAIRS: [CountdownUnit, CountdownUnit][] = [
  [
    [DAY_MS, "d"],
    [HOUR_MS, "h"],
  ],
  [
    [HOUR_MS, "h"],
    [MINUTE_MS, "m"],
  ],
  [
    [MINUTE_MS, "m"],
    [1000, "s"],
  ],
];

/** "T−3d 4h", "T−3h 12m", "T−12m 30s", then "T−0" once the NET passes. */
export function formatCountdown(netIso: string, nowMs: number): string {
  const remaining = new Date(netIso).getTime() - nowMs;
  if (Number.isNaN(remaining)) return "Invalid Date";
  if (remaining <= 0) return `T${MINUS}0`;

  const [[bigMs, bigLabel], [smallMs, smallLabel]] =
    COUNTDOWN_PAIRS.find(([[ms]]) => remaining >= ms) ??
    COUNTDOWN_PAIRS[COUNTDOWN_PAIRS.length - 1];
  const big = Math.floor(remaining / bigMs);
  const small = Math.floor((remaining % bigMs) / smallMs);
  return `T${MINUS}${big}${bigLabel} ${small}${smallLabel}`;
}
