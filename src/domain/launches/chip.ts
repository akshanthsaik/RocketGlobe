/**
 * Launch status as a short plain-English label. The raw feed string rides
 * along for the tooltip; `variant` picks the chip's colour treatment.
 */
type LaunchChipVariant =
  | "go"
  | "pending"
  | "hold"
  | "flew"
  | "qualified"
  | "lost"
  | "unknown";

interface LaunchChip {
  label: string;
  variant: LaunchChipVariant;
  /** The feed's original status string, for `title`. Null when unrecorded. */
  raw: string | null;
}

export function getLaunchChip(status?: string | null): LaunchChip {
  if (!status) {
    return { label: "Unrecorded", variant: "unknown", raw: null };
  }

  const s = status.toLowerCase();

  // Order matters: "Success (Partial Failure)" contains all three of
  // "success", "partial" and "failure", and reads as a qualified success.
  if (s.includes("hold")) {
    return { label: "On hold", variant: "hold", raw: status };
  }
  if (s.includes("partial")) {
    return { label: "Flew, qualified", variant: "qualified", raw: status };
  }
  if (s.includes("failure") || s.includes("failed")) {
    return { label: "Lost", variant: "lost", raw: status };
  }
  if (s.includes("success")) {
    return { label: "Flew", variant: "flew", raw: status };
  }
  if (s.includes("go")) {
    return { label: "Go for launch", variant: "go", raw: status };
  }
  return { label: "Date not fixed", variant: "pending", raw: status };
}
