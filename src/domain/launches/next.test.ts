import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Launch } from "../../api/types";
import { getNextLaunch, isTimeConfirmed } from "./next";

const NOW = Date.parse("2026-12-01T12:00:00Z");
const MINUTE = 60_000;
const at = (offsetMs: number) => new Date(NOW + offsetMs).toISOString();

const launch = (
  id: number,
  status_abbrev: string | null,
  net: string | null,
): Launch => ({ id, name: `Launch ${id}`, status_abbrev, net });

describe("getNextLaunch", () => {
  // isUpcomingLaunch reads the wall clock, so keep it in step with NOW.
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns the soonest upcoming launch", () => {
    const launches = [
      launch(1, "TBD", at(3 * 60 * MINUTE)),
      launch(2, "TBC", at(30 * MINUTE)),
      launch(3, "TBD", at(90 * MINUTE)),
    ];
    expect(getNextLaunch(launches, NOW)?.id).toBe(2);
  });

  it("includes Go launches", () => {
    const launches = [
      launch(1, "TBD", at(60 * MINUTE)),
      launch(2, "Go", at(20 * MINUTE)),
    ];
    expect(getNextLaunch(launches, NOW)?.id).toBe(2);
  });

  it("prefers an in-flight launch, the most recent if several", () => {
    const launches = [
      launch(1, "Go", at(5 * MINUTE)),
      launch(2, "In Flight", at(-40 * MINUTE)),
      launch(3, "In Flight", at(-10 * MINUTE)),
    ];
    expect(getNextLaunch(launches, NOW)?.id).toBe(3);
  });

  it("ignores a stale in-flight launch in favour of the real next one", () => {
    const launches = [
      launch(1, "Go", at(5 * MINUTE)),
      launch(2, "In Flight", at(-7 * 60 * MINUTE)),
    ];
    expect(getNextLaunch(launches, NOW)?.id).toBe(1);
  });

  it("keeps a launch sitting at T-0 for up to an hour", () => {
    expect(getNextLaunch([launch(1, "Go", at(-59 * MINUTE))], NOW)?.id).toBe(1);
    expect(getNextLaunch([launch(1, "Go", at(-61 * MINUTE))], NOW)).toBeNull();
  });

  it("skips finished and undated launches", () => {
    const launches = [
      launch(1, "Success", at(-5 * MINUTE)),
      launch(2, "TBD", null),
      launch(3, "In Flight", null),
      launch(4, "TBD", "not a date"),
      launch(5, "Success", at(5 * MINUTE)),
    ];
    expect(getNextLaunch(launches, NOW)).toBeNull();
  });

  it("returns null for no launches", () => {
    expect(getNextLaunch([], NOW)).toBeNull();
  });
});

describe("isTimeConfirmed", () => {
  it.each([
    ["Go", true],
    ["In Flight", true],
    ["TBD", false],
    ["TBC", false],
    ["Hold", false],
    ["Success", false],
    [null, false],
  ])("%s -> %s", (status, expected) => {
    expect(isTimeConfirmed(launch(1, status, at(0)))).toBe(expected);
  });
});
