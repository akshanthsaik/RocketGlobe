import type { Launch } from "../../api/types";

/**
 * Lead time until a launch flies. Buckets are cumulative ("Next 30 days"
 * includes the next 7), and an overdue launch counts as imminent.
 */
export type ScheduleWindow = "7d" | "30d" | "90d" | "beyond" | "undated";

export const SCHEDULE_WINDOWS: { value: ScheduleWindow; label: string }[] = [
  { value: "7d", label: "Next 7 days" },
  { value: "30d", label: "Next 30 days" },
  { value: "90d", label: "Next 90 days" },
  { value: "beyond", label: "Beyond 90 days" },
  { value: "undated", label: "No date set" },
];

const DAY_MS = 1000 * 60 * 60 * 24;

export function matchesScheduleWindow(
  launch: Launch,
  window: ScheduleWindow,
  now: number = Date.now(),
): boolean {
  // Missing and unparseable dates both belong to `undated`.
  const net = launch.net ? new Date(launch.net).getTime() : Number.NaN;
  if (Number.isNaN(net)) return window === "undated";
  if (window === "undated") return false;

  if (window === "beyond") return net > now + 90 * DAY_MS;

  const days = window === "7d" ? 7 : window === "30d" ? 30 : 90;
  return net <= now + days * DAY_MS;
}
