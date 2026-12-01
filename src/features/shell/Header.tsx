import { ENTITY_ORDER, moduleFor } from "../../entities/registry";
import { formatDate, formatTimeAgo } from "../../domain/format";
import { formatWait } from "../../domain/sync/retry";
import { useAppStore } from "../../store";
import { Icon } from "../../ui/Icon";
import { PaletteLauncher } from "../palette/PaletteLauncher";
import { SyncStrip } from "../sync/SyncStrip";
import { useSyncContext } from "../sync/syncContext";
import "./Header.css";

const MODES = ENTITY_ORDER.map((kind) => {
  const { mode, navLabel } = moduleFor(kind);
  return { mode, label: navLabel };
});

export function Header() {
  const globeMode = useAppStore((s) => s.globeMode);
  const setGlobeMode = useAppStore((s) => s.setGlobeMode);
  const sidebarOpen = useAppStore((s) => s.sidebarOpen);
  const toggleSidebar = useAppStore((s) => s.toggleSidebar);

  const {
    sync,
    isSyncing,
    run,
    feedback,
    isCoolingDown,
    cooldownSeconds,
    lastSyncedAt,
    nowMs,
  } = useSyncContext();

  const syncStatus = isSyncing
    ? "Syncing"
    : isCoolingDown
      ? `Wait ${formatWait(cooldownSeconds)}`
      : lastSyncedAt
        ? `Synced ${formatTimeAgo(lastSyncedAt, nowMs)}`
        : "Not synced yet";

  return (
    <>
      <header className="header">
        <div className="header-brand">
          <button
            className="sidebar-toggle-btn"
            type="button"
            onClick={toggleSidebar}
            aria-label={sidebarOpen ? "Close panel" : "Open panel"}
          >
            <Icon name={sidebarOpen ? "close" : "menu"} size={18} />
          </button>

          <img className="brand-mark" src="/brand-mark.svg" alt="" />
          <h1 className="brand-name">ROCKETGLOBE</h1>
        </div>

        <nav className="header-nav" aria-label="View mode">
          {MODES.map(({ mode, label }) => (
            <button
              key={mode}
              className={`nav-btn ${globeMode === mode ? "active" : ""}`}
              type="button"
              onClick={() => setGlobeMode(mode)}
              aria-pressed={globeMode === mode}
            >
              {label}
            </button>
          ))}
        </nav>

        <div className="header-actions">
          <PaletteLauncher />
          <button
            className="sync-btn"
            type="button"
            onClick={() => sync()}
            disabled={isSyncing || isCoolingDown}
            title="Fetch new data from Launch Library 2. Runs in the background and can take several minutes."
          >
            <span className="sync-btn-text">
              <span className="sync-btn-label">Sync</span>
              <span
                className="sync-btn-status"
                title={
                  lastSyncedAt
                    ? `Last synced ${formatDate(lastSyncedAt)}`
                    : "Showing the snapshot bundled with the app"
                }
              >
                {syncStatus}
              </span>
            </span>
          </button>
        </div>
      </header>

      {/* While a run is in flight the strip shows per-stage progress; after
          it ends the banner reports the outcome. Never both. */}
      {isSyncing && run ? (
        <SyncStrip run={run} />
      ) : (
        feedback && (
          <div
            className={`sync-feedback sync-feedback-${feedback.type}`}
            role="status"
            aria-live="polite"
          >
            {feedback.message}
          </div>
        )
      )}
    </>
  );
}
