import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LaunchStage } from "../domain/launches/stages";
import { makeLaunch } from "../test/factories";
import { resetStore, seedStore, store } from "../test/store";

const launches = [
  makeLaunch({ id: 1, net: "2000-01-01T00:00:00Z" }),
  makeLaunch({ id: 2, net: "2001-01-01T00:00:00Z" }),
  makeLaunch({ id: 3, net: null }),
  makeLaunch({ id: 4, net: "2002-01-01T00:00:00Z" }),
];
const start = new Date("2000-01-01T00:00:00Z");

const position = () => ({
  date: store().timelineDate?.toISOString().slice(0, 4) ?? null,
  selected: store().selection.launch?.id ?? null,
  playing: store().isTimelinePlaying,
});

beforeEach(() => {
  resetStore();
  seedStore({ launches, timelineRange: [start, new Date()] });
});

describe("timeline and stage", () => {
  it.each<[string, () => void, LaunchStage, boolean]>([
    [
      "enabling forces Previous",
      () => store().setTimelineEnabled(true),
      "previous",
      true,
    ],
    [
      "staying on Previous keeps it on",
      () => {
        store().setTimelineEnabled(true);
        store().setLaunchStage("previous");
      },
      "previous",
      true,
    ],
    [
      "leaving Previous turns it off",
      () => {
        store().setTimelineEnabled(true);
        store().setLaunchStage("decided");
      },
      "decided",
      false,
    ],
    [
      "disabling leaves the stage alone",
      () => {
        store().setLaunchStage("decided");
        store().setTimelineEnabled(false);
      },
      "decided",
      false,
    ],
  ])("%s", (_, act, stage, enabled) => {
    act();
    expect(store().launchStage).toBe(stage);
    expect(store().timelineEnabled).toBe(enabled);
  });
});

describe("stepping", () => {
  it("does nothing before a date is set", () => {
    store().nextLaunch();
    store().prevLaunch();
    expect(position()).toEqual({ date: null, selected: null, playing: false });
  });

  it("steps over undated launches in both directions and stops at either end", () => {
    store().setTimelineDate(new Date("2000-06-01T00:00:00Z"));

    store().nextLaunch();
    expect(position()).toMatchObject({ date: "2001", selected: 2 });
    store().nextLaunch();
    store().nextLaunch();
    expect(position()).toMatchObject({ date: "2002", selected: 4 });

    store().prevLaunch();
    store().prevLaunch();
    store().prevLaunch();
    expect(position()).toMatchObject({ date: "2000", selected: 1 });
  });

  it("resets to the start of the range and stops playing", () => {
    store().setTimelineDate(new Date("2001-06-01T00:00:00Z"));
    store().playTimeline();
    store().resetTimeline();
    expect(position()).toMatchObject({ date: "2000", playing: false });
  });
});

describe("playback", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  it("starts at the range start, steps after a delay, then once per interval", () => {
    store().playTimeline();
    expect(position()).toEqual({ date: "2000", selected: null, playing: true });

    vi.advanceTimersByTime(500);
    expect(position()).toMatchObject({ date: "2001", selected: 2 });

    vi.advanceTimersByTime(3999);
    expect(position().selected).toBe(2);
    vi.advanceTimersByTime(1);
    expect(position()).toMatchObject({ date: "2002", selected: 4 });

    vi.advanceTimersByTime(4000);
    expect(position()).toMatchObject({ selected: 4, playing: false });
  });

  it("steps twice as often at 2x", () => {
    store().setTimelineSpeed(2);
    store().playTimeline();
    vi.advanceTimersByTime(500 + 2000);
    expect(position().selected).toBe(4);
  });

  it("stops stepping when paused", () => {
    store().playTimeline();
    vi.advanceTimersByTime(500);
    store().pauseTimeline();
    vi.advanceTimersByTime(10_000);
    expect(position()).toMatchObject({ selected: 2, playing: false });
  });

  it("stops at once with nothing to play", () => {
    seedStore({ launches: [], timelineRange: null });
    store().playTimeline();
    vi.advanceTimersByTime(500);
    expect(position().playing).toBe(false);
  });
});
