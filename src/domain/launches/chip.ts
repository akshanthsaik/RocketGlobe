import type { Launch } from "../../api/types";

export type LaunchChipVariant =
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
  /** The feed's display name, for the tooltip. Null when unrecorded. */
  raw: string | null;
}

/** Plain-English label and status variant per LL2 status abbreviation. */
const CHIPS: Record<string, Omit<LaunchChip, "raw">> = {
  Go: { label: "Go for launch", variant: "go" },
  TBD: { label: "Date not fixed", variant: "pending" },
  TBC: { label: "Date not fixed", variant: "pending" },
  Hold: { label: "On hold", variant: "hold" },
  "In Flight": { label: "In flight", variant: "go" },
  Success: { label: "Flew", variant: "flew" },
  Deployed: { label: "Payload deployed", variant: "flew" },
  "Partial Failure": { label: "Flew, qualified", variant: "qualified" },
  Failure: { label: "Lost", variant: "lost" },
};

const UNRECORDED: Omit<LaunchChip, "raw"> = {
  label: "Unrecorded",
  variant: "unknown",
};

export function getLaunchChip(
  launch: Pick<Launch, "status" | "status_abbrev">,
): LaunchChip {
  const chip =
    (launch.status_abbrev && CHIPS[launch.status_abbrev]) || UNRECORDED;
  return { ...chip, raw: launch.status ?? null };
}

/** TBD/TBC: LL2 has fixed only the month, so no day or time should show. */
export function isDateFixed(
  launch: Pick<Launch, "status" | "status_abbrev">,
): boolean {
  return getLaunchChip(launch).variant !== "pending";
}
