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
