import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { FUTURE, makeLaunch, makePad } from "../../test/factories";
import { resetStore, seedStore, store } from "../../test/store";
import { SyncContext, type SyncController } from "../sync/syncContext";
import { PaletteLauncher } from "./PaletteLauncher";

const idleSync: SyncController = {
  sync: vi.fn(async () => {}),
  isSyncing: false,
  run: null,
  feedback: null,
  isCoolingDown: false,
  cooldownSeconds: 0,
  lastSyncedAt: null,
  nowMs: Date.now(),
};

it("opens on Ctrl+K, finds a launch and opens it in launches mode", () => {
  resetStore();
  const pad = makePad({ name: "LC-39A" });
  const starlink = makeLaunch({
    name: "Falcon 9 | Starlink Group 7",
    net: FUTURE,
    pad_id: pad.id,
  });
  seedStore({
    pads: [pad],
    launches: [makeLaunch({ name: "Atlas V | GOES-U", net: FUTURE }), starlink],
  });
  store().setGlobeMode("pads");

  render(
    <SyncContext.Provider value={idleSync}>
      <PaletteLauncher />
    </SyncContext.Provider>,
  );
  fireEvent.keyDown(document, { key: "k", ctrlKey: true });

  const input = screen.getByRole("combobox");
  expect(document.activeElement).toBe(input);
  fireEvent.change(input, { target: { value: "starlink" } });
  expect(screen.getByRole("option", { selected: true }).textContent).toContain(
    "Starlink Group 7",
  );

  fireEvent.keyDown(input, { key: "Enter" });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(store().globeMode).toBe("launches");
  expect(store().selection.launch).toBe(starlink);
});
