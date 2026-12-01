import { describe, expect, it, vi } from "vitest";
import { COMMANDS, matchCommands, type CommandSync } from "./commands";

const labels = (query: string) =>
  matchCommands(query).map((command) => command.label);

const idleSync: CommandSync = {
  sync: vi.fn(async () => {}),
  isSyncing: false,
  isCoolingDown: false,
  cooldownSeconds: 0,
};

describe("matchCommands", () => {
  it("lists every command for an empty query", () => {
    expect(labels("  ")).toHaveLength(COMMANDS.length);
  });

  it("finds commands by label and by keyword", () => {
    expect(labels("go to pads")).toEqual(["Go to Pads"]);
    expect(labels("reload")).toEqual(["Refresh data"]);
    expect(labels("starlink")).toEqual([]);
  });

  it("explains why Sync now is unavailable", () => {
    const [syncNow] = matchCommands("sync now");
    expect(syncNow.unavailable?.(idleSync)).toBeNull();
    expect(syncNow.unavailable?.({ ...idleSync, isSyncing: true })).toBe(
      "A sync is already running",
    );
    expect(
      syncNow.unavailable?.({
        ...idleSync,
        isCoolingDown: true,
        cooldownSeconds: 120,
      }),
    ).toBe("Rate limited, try again in about 2 min");
  });
});
