import { createContext, useContext } from "react";
import type { useSync } from "./useSync";

export type SyncController = ReturnType<typeof useSync>;

export const SyncContext = createContext<SyncController | null>(null);

/** The app's one sync instance, shared by the header and the command palette. */
export function useSyncContext(): SyncController {
  const controller = useContext(SyncContext);
  if (!controller) throw new Error("useSyncContext needs a SyncProvider");
  return controller;
}
