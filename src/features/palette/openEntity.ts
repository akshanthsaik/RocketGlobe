import type { EntityKind } from "../../entities/kinds";
import { moduleFor } from "../../entities/registry";
import { useAppStore } from "../../store";

/**
 * Switches to the kind's mode, then opens the item. In that order, because
 * setGlobeMode resets the sidebar stack the item is pushed onto.
 */
export function openEntity(kind: EntityKind, id: number): void {
  const state = useAppStore.getState();
  state.setGlobeMode(moduleFor(kind).mode);
  if (kind === "launch") {
    const launch = state.launches.find((item) => item.id === id);
    if (launch) state.selectLaunch(launch);
  } else {
    state.navigateTo(kind, id);
  }
}
