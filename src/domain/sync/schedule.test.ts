import { describe, expect, it } from "vitest";
import { AUTO_SYNC_MAX_AGE_MS, isSyncDue } from "./schedule";

const NOW = Date.parse("2026-12-01T12:00:00Z");
const HOUR = 3_600_000;
const ago = (ms: number) => new Date(NOW - ms).toISOString();

describe("isSyncDue", () => {
  it("defaults to a six hour max age", () => {
    expect(AUTO_SYNC_MAX_AGE_MS).toBe(6 * HOUR);
  });

  it("is due when never synced or the timestamp is unreadable", () => {
    expect(isSyncDue(null, NOW)).toBe(true);
    expect(isSyncDue("yesterday-ish", NOW)).toBe(true);
  });

  it("is due only once the data is older than the max age", () => {
    expect(isSyncDue(ago(5 * HOUR), NOW)).toBe(false);
    expect(isSyncDue(ago(6 * HOUR), NOW)).toBe(false);
    expect(isSyncDue(ago(6 * HOUR + 1000), NOW)).toBe(true);
  });

  it("honours a custom max age", () => {
    expect(isSyncDue(ago(2 * HOUR), NOW, HOUR)).toBe(true);
    expect(isSyncDue(ago(2 * HOUR), NOW, 3 * HOUR)).toBe(false);
  });

  it("treats a future timestamp as fresh", () => {
    expect(isSyncDue(ago(-HOUR), NOW)).toBe(false);
  });
});
