import { ENTITY_ORDER, moduleFor } from "../../entities/registry";
import { formatDate, formatTimeAgo } from "../../domain/format";
import { formatWait } from "../../domain/sync/retry";
import { useAppStore } from "../../store";
import { Icon } from "../../ui/Icon";
import { SyncStrip } from "../sync/SyncStrip";
import { useSync } from "../sync/useSync";
import { BrandMark } from "./BrandMark";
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
  const fetchAllData = useAppStore((s) => s.fetchAllData);
  const isLoading = useAppStore((s) => s.isLoading);

  const {
    sync,
    isSyncing,
    run,
    feedback,
    isCoolingDown,
    cooldownSeconds,
    lastSyncedAt,
    nowMs,
  } = useSync();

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

          <BrandMark />

          <div className="brand-text">
            <h1 className="brand-name">ROCKETGLOBE</h1>
            <span className="brand-tagline">Launch tracker</span>
          </div>
        </div>

        <nav className="header-nav" aria-label="View mode">
          {MODES.map(({ mode, label }, index) => (
            <button
              key={mode}
              className={`nav-btn ${globeMode === mode ? "active" : ""}`}
              type="button"
              onClick={() => setGlobeMode(mode)}
              aria-pressed={globeMode === mode}
            >
              <span className="nav-btn-index">
                {String(index + 1).padStart(2, "0")}
              </span>
              <span className="nav-btn-label">{label}</span>
            </button>
          ))}
        </nav>

        <div className="header-actions">
          {!isSyncing && (
            <span
              className="sync-last"
              title={
                lastSyncedAt
                  ? `Last synced ${formatDate(lastSyncedAt)}`
                  : "Showing the snapshot bundled with the app"
              }
            >
              {lastSyncedAt
                ? `Synced ${formatTimeAgo(lastSyncedAt, nowMs)}`
                : "Not synced yet"}
            </span>
          )}
          <button
            className={`sync-btn ${isSyncing ? "loading" : ""}`}
            type="button"
            onClick={sync}
            disabled={isSyncing || isCoolingDown}
            title="Fetch new data from Launch Library 2. Runs in the background and can take several minutes."
          >
            <span className="sync-btn-dot" aria-hidden="true" />
            <span className="action-label">
              {isSyncing
                ? "Syncing"
                : isCoolingDown
                  ? `Wait ${formatWait(cooldownSeconds)}`
                  : "Sync"}
            </span>
          </button>

          <button
            className={`refresh-btn ${isLoading ? "loading" : ""}`}
            type="button"
            onClick={() => fetchAllData()}
            disabled={isLoading}
            title="Re-read the local database"
          >
            <Icon
              name="refresh"
              size={14}
              className={`action-icon ${isLoading ? "spinning" : ""}`}
            />
            <span className="action-label">Refresh</span>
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
