import { describe, expect, it } from "vitest";
import { AUTO_RETRY_MS, shouldAutoSync, type AutoSyncInput } from "./autoSync";

const idle: AutoSyncInput = {
  lastSyncedAt: "2026-12-02T01:00:00Z",
  lastAttemptMs: null,
  isSyncing: false,
  isCoolingDown: false,
  isDev: false,
  nowMs: Date.parse("2026-12-02T12:00:00Z"),
};

describe("shouldAutoSync", () => {
  it("syncs stale or never-synced data, but only once the last sync time is read", () => {
    expect(shouldAutoSync(idle)).toBe(true);
    expect(shouldAutoSync({ ...idle, lastSyncedAt: null })).toBe(true);
    expect(shouldAutoSync({ ...idle, lastSyncedAt: undefined })).toBe(false);
    expect(
      shouldAutoSync({ ...idle, lastSyncedAt: "2026-12-02T10:00:00Z" }),
    ).toBe(false);
  });

  it("never syncs from a dev build, during a sync or during a cooldown", () => {
    expect(shouldAutoSync({ ...idle, isDev: true })).toBe(false);
    expect(shouldAutoSync({ ...idle, isSyncing: true })).toBe(false);
    expect(shouldAutoSync({ ...idle, isCoolingDown: true })).toBe(false);
  });

  it("retries a failed automatic attempt at most once an hour", () => {
    const justTried = { ...idle, lastAttemptMs: idle.nowMs - 60_000 };
    expect(shouldAutoSync(justTried)).toBe(false);
    expect(
      shouldAutoSync({ ...idle, lastAttemptMs: idle.nowMs - AUTO_RETRY_MS }),
    ).toBe(true);
  });
});
