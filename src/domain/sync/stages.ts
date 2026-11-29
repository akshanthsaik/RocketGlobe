import { SYNC_STAGES, type SyncRun, type SyncStage } from "../../api/types";
import { formatWait } from "./retry";

type StageState = "done" | "active" | "pending" | "skipped" | "blocked";

interface Stage {
  name: SyncStage;
  label: string;
  state: StageState;
  detail: string;
}

const STAGE_LABELS: Record<SyncStage, string> = {
  agencies: "Agencies",
  pads: "Pads",
  rockets: "Rockets",
  launches: "Launches",
};

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** One run as one progress cell per synced resource. */
export function deriveStages(run: SyncRun): Stage[] {
  const stats = run.stats ?? {};
  const skipped = Array.isArray(stats._skipped)
    ? (stats._skipped as string[])
    : [];
  const rateLimited =
    stats._rate_limited && typeof stats._rate_limited === "object"
      ? (stats._rate_limited as Record<string, unknown>)
      : {};

  const currentIndex = run.current_resource
    ? SYNC_STAGES.indexOf(run.current_resource as SyncStage)
    : -1;
  const finished = !run.is_active;

  return SYNC_STAGES.map((name, index) => {
    const count = asNumber(stats[name]);
    const wait = asNumber(rateLimited[name]);
    // Skips are recorded as either the bare name or "name:reason".
    const wasSkipped = skipped.some(
      (entry) => entry === name || entry.startsWith(`${name}:`),
    );

    let state: StageState;
    if (wait != null) state = "blocked";
    else if (wasSkipped) state = "skipped";
    else if (finished) state = "done";
    else if (index < currentIndex) state = "done";
    else if (index === currentIndex) state = "active";
    else state = "pending";

    let detail: string;
    if (state === "blocked") {
      detail = wait != null ? `Retry in ${formatWait(wait)}` : "Rate limited";
    } else if (state === "skipped") {
      detail = "Already current";
    } else if (state === "active") {
      detail = count != null && count > 0 ? `${count} so far` : "Working";
    } else if (state === "done") {
      if (count == null) detail = "Done";
      else detail = count === 0 ? "No changes" : `${count} updated`;
    } else {
      detail = "Waiting";
    }

    return { name, label: STAGE_LABELS[name], state, detail };
  });
}
