import { describe, it, expect } from "vitest";
import type { Launch } from "../../api/types";
import { matchesScheduleWindow } from "./schedule";

function launch(overrides: Partial<Launch> & { id: number }): Launch {
  return { name: `L${overrides.id}`, ...overrides };
}

describe("matchesScheduleWindow", () => {
  const now = Date.now();
  const inDays = (n: number) =>
    new Date(now + n * 24 * 60 * 60 * 1000).toISOString();

  it("treats the buckets as cumulative horizons", () => {
    const soon = launch({ id: 1, net: inDays(3) });
    expect(matchesScheduleWindow(soon, "7d", now)).toBe(true);
    expect(matchesScheduleWindow(soon, "30d", now)).toBe(true);
    expect(matchesScheduleWindow(soon, "90d", now)).toBe(true);
    expect(matchesScheduleWindow(soon, "beyond", now)).toBe(false);
  });

  it("excludes a launch from horizons shorter than its date", () => {
    const later = launch({ id: 2, net: inDays(45) });
    expect(matchesScheduleWindow(later, "7d", now)).toBe(false);
    expect(matchesScheduleWindow(later, "30d", now)).toBe(false);
    expect(matchesScheduleWindow(later, "90d", now)).toBe(true);
  });

  it("puts a far-future launch in beyond, and only there", () => {
    const distant = launch({ id: 3, net: inDays(200) });
    expect(matchesScheduleWindow(distant, "beyond", now)).toBe(true);
    expect(matchesScheduleWindow(distant, "90d", now)).toBe(false);
  });

  it("counts an overdue launch as imminent rather than dropping it", () => {
    // A slipped launch still classified as upcoming has a date in the past.
    // It has to land somewhere, and "imminent" is the honest reading.
    const overdue = launch({ id: 4, status: "TBD", net: inDays(-2) });
    expect(matchesScheduleWindow(overdue, "7d", now)).toBe(true);
  });

  it("routes undated launches to their own bucket only", () => {
    const undated = launch({ id: 5, net: null });
    expect(matchesScheduleWindow(undated, "undated", now)).toBe(true);
    expect(matchesScheduleWindow(undated, "7d", now)).toBe(false);
    expect(matchesScheduleWindow(undated, "beyond", now)).toBe(false);
  });

  it("treats an unparseable date as undated rather than throwing", () => {
    const broken = launch({ id: 6, net: "not a date" });
    expect(matchesScheduleWindow(broken, "undated", now)).toBe(true);
    expect(matchesScheduleWindow(broken, "30d", now)).toBe(false);
  });
});
