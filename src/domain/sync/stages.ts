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

  const currentIndex = SYNC_STAGES.indexOf(run.current_resource as SyncStage);

  return SYNC_STAGES.map((name, index) => {
    const count = asNumber(stats[name]);
    const wait = asNumber(rateLimited[name]);
    // Skips are recorded as either the bare name or "name:reason".
    const wasSkipped = skipped.some(
      (entry) => entry === name || entry.startsWith(`${name}:`),
    );

    const cell = (state: StageState, detail: string): Stage => ({
      name,
      label: STAGE_LABELS[name],
      state,
      detail,
    });

    if (wait != null) return cell("blocked", `Retry in ${formatWait(wait)}`);
    if (wasSkipped) return cell("skipped", "Already current");
    if (!run.is_active || index < currentIndex) {
      if (count == null) return cell("done", "Done");
      return cell("done", count === 0 ? "No changes" : `${count} updated`);
    }
    if (index === currentIndex) {
      return cell(
        "active",
        count != null && count > 0 ? `${count} so far` : "Working",
      );
    }
    return cell("pending", "Waiting");
  });
}
