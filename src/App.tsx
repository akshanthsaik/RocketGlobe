import { useEffect, useState } from "react";
import { AnimatePresence } from "framer-motion";
import { Globe } from "./features/globe/Globe";
import { Header } from "./features/shell/Header";
import { StartupNotice } from "./features/shell/StartupNotice";
import { WelcomeScreen } from "./features/shell/WelcomeScreen";
import { Sidebar } from "./features/sidebar/Sidebar";
import { SyncProvider } from "./features/sync/SyncProvider";
import { Timeline } from "./features/timeline/Timeline";
import { UpdateDialog } from "./features/update/UpdateDialog";
import { useAppStore } from "./store";
import "./App.css";

const WELCOME_SEEN_KEY = "rocketglobe-welcome-seen";

function hasSeenWelcome(): boolean {
  try {
    return localStorage.getItem(WELCOME_SEEN_KEY) === "1";
  } catch {
    // Storage can be unavailable; fail toward showing the app, not the welcome screen.
    return true;
  }
}

function App() {
  const [showWelcome, setShowWelcome] = useState(() => !hasSeenWelcome());

  const dismissWelcome = () => {
    try {
      localStorage.setItem(WELCOME_SEEN_KEY, "1");
    } catch {
      // Nothing to persist to - it'll just show again next launch.
    }
    setShowWelcome(false);
  };

  const fetchAllData = useAppStore((state) => state.fetchAllData);
  const isLoading = useAppStore((state) => state.isLoading);
  const error = useAppStore((state) => state.error);
  const lastRefresh = useAppStore((state) => state.lastRefresh);
  const globeMode = useAppStore((state) => state.globeMode);
  const timelineEnabled = useAppStore((state) => state.timelineEnabled);
  const showTimeline = globeMode === "launches" && timelineEnabled;

  useEffect(() => {
    fetchAllData();
  }, [fetchAllData]);

  // Only the first load has nothing to show; a later refresh keeps the data on screen.
  const isColdStart = isLoading && lastRefresh === null;

  return (
    <SyncProvider>
      <div className="app">
        <Header />

        <div className={`main-container${isColdStart ? "" : " content-ready"}`}>
          <Sidebar />

          {/* The timeline takes height from the globe rather than covering it. */}
          <div className="globe-column">
            <Globe />
            <AnimatePresence>
              {showTimeline && <Timeline key="launch-timeline" />}
            </AnimatePresence>
          </div>
        </div>

        {/* A first run shows the welcome screen instead; data loads behind it. */}
        {showWelcome ? (
          <WelcomeScreen onDismiss={dismissWelcome} />
        ) : (
          (isColdStart || error) && (
            <StartupNotice error={error} onRetry={fetchAllData} />
          )
        )}

        <UpdateDialog />
      </div>
    </SyncProvider>
  );
}

export default App;
