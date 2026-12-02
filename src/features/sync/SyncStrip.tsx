import type { SyncRun } from "../../api/types";
import { deriveStages } from "../../domain/sync/stages";
import "./SyncStrip.css";

export function SyncStrip({ run }: { run: SyncRun }) {
  const queued = run.status === "queued";
  const note =
    run.message ??
    (queued
      ? "Waiting for the worker to pick this up."
      : "This runs in the background; the app stays usable while it works.");

  return (
    <div className="sync-strip" role="status" aria-live="polite">
      <div className="sync-strip-head">
        <div className="sync-strip-kicker">
          {queued ? "Queued" : "In progress"}
        </div>
        <div className="sync-strip-title">
          {queued ? "Starting sync" : "Syncing from Launch Library 2"}
        </div>
      </div>

      <ol className="sync-strip-stages">
        {deriveStages(run).map((stage) => (
          <li
            key={stage.name}
            className={`sync-stage sync-stage-${stage.state}`}
            aria-current={stage.state === "active" ? "step" : undefined}
          >
            <div className="sync-stage-name">{stage.label}</div>
            <div className="sync-stage-detail">{stage.detail}</div>
          </li>
        ))}
      </ol>

      <p className="sync-strip-note">{note}</p>
    </div>
  );
}
