import type { ReactNode } from "react";
import { SyncContext } from "./syncContext";
import { useAutoSync } from "./useAutoSync";
import { useSync } from "./useSync";

export function SyncProvider({ children }: { children: ReactNode }) {
  const controller = useSync();
  useAutoSync(controller);
  return (
    <SyncContext.Provider value={controller}>{children}</SyncContext.Provider>
  );
}
