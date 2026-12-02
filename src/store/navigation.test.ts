import { beforeEach, describe, expect, it } from "vitest";
import type { GlobeMode, View } from "../entities/kinds";
import { makeLaunch, makePad, makeRocket } from "../test/factories";
import { resetStore, seedStore, store } from "../test/store";

const launch = makeLaunch({ id: 1, pad_id: 1 });

/** The stack as "launch-list" or "<kind>:<id|root>". */
const stack = () =>
  store().sidebarViewStack.map((view: View) =>
    view.type === "launch-list"
      ? "launch-list"
      : `${view.kind}:${view.data?.id ?? "root"}`,
  );

const selected = () =>
  Object.entries(store().selection)
    .filter(([, item]) => item)
    .map(([kind]) => kind);

beforeEach(() => {
  resetStore();
  seedStore({
    launches: [launch],
    pads: [makePad({ id: 1 })],
    rockets: [makeRocket({ id: 70 })],
  });
});

describe("setGlobeMode", () => {
  it.each<[GlobeMode, string]>([
    ["launches", "launch-list"],
    ["pads", "pad:root"],
    ["rockets", "rocket:root"],
    ["agencies", "agency:root"],
  ])("roots %s mode at %s and clears the selection", (mode, root) => {
    store().navigateTo("pad", 1);
    store().setGlobeMode(mode);
    expect(stack()).toEqual([root]);
    expect(selected()).toEqual([]);
  });

  it("stops and hides the timeline when leaving launches mode", () => {
    seedStore({
      launches: [launch],
      timelineEnabled: true,
      isTimelinePlaying: true,
    });
    store().setGlobeMode("launches");
    expect(store().timelineEnabled).toBe(true);

    store().setGlobeMode("pads");
    expect(store()).toMatchObject({
      timelineEnabled: false,
      isTimelinePlaying: false,
    });
  });
});

describe("popSidebarView", () => {
  it.each<[string, GlobeMode, () => void, string[], string[]]>([
    [
      "from a launch back to the launch list",
      "launches",
      () => store().selectLaunch(launch),
      ["launch-list"],
      [],
    ],
    [
      "at the root, staying put",
      "launches",
      () => store().focus("pad", 1),
      ["launch-list"],
      [],
    ],
    [
      "from a launch opened in pads mode with no pad selected",
      "pads",
      () => store().selectLaunch(launch),
      ["pad:root"],
      [],
    ],
    [
      "from a related entity back to the root kind's detail",
      "pads",
      () => {
        store().navigateTo("pad", 1);
        store().navigateTo("rocket", 70);
      },
      ["pad:root", "pad:1"],
      ["pad", "rocket"],
    ],
    [
      "at a non-launch root after a globe focus",
      "pads",
      () => store().focus("pad", 1),
      ["pad:root"],
      [],
    ],
  ])("goes %s", (_, mode, act, expectedStack, expectedSelection) => {
    store().setGlobeMode(mode);
    act();
    store().popSidebarView();
    expect(stack()).toEqual(expectedStack);
    expect(selected()).toEqual(expectedSelection);
  });

  it("returns to the pad list after backing out of a pad", () => {
    store().setGlobeMode("pads");
    store().navigateTo("pad", 1);
    store().popSidebarView();
    expect(stack()).toEqual(["pad:root"]);
    expect(selected()).toEqual([]);
  });

  it("returns to a globe-focused pad after backing out of one of its launches", () => {
    store().setGlobeMode("pads");
    store().focus("pad", 1);
    store().selectLaunch(store().launches[0]);
    store().popSidebarView();
    expect(stack()).toEqual(["pad:root"]);
    expect(selected()).toContain("pad");
  });
});

describe("selection", () => {
  it("navigateTo selects, opens the detail and the sidebar; an unknown id is ignored", () => {
    seedStore({ pads: [makePad({ id: 1 })], sidebarOpen: false });
    store().navigateTo("pad", 99);
    expect(stack()).toEqual(["launch-list"]);
    expect(store().sidebarOpen).toBe(false);

    store().navigateTo("pad", 1);
    expect(stack()).toEqual(["launch-list", "pad:1"]);
    expect(selected()).toEqual(["pad"]);
    expect(store().sidebarOpen).toBe(true);
  });

  it("focus selects for the globe without touching the sidebar", () => {
    store().focus("pad", 1);
    expect(selected()).toEqual(["pad"]);
    expect(stack()).toEqual(["launch-list"]);
  });

  it("selectLaunch pushes the launch's detail; clearing it pushes nothing", () => {
    store().selectLaunch(launch);
    expect(stack()).toEqual(["launch-list", "launch:1"]);

    store().selectLaunch(null);
    expect(stack()).toEqual(["launch-list", "launch:1"]);
    expect(selected()).toEqual([]);
  });
});

describe("showPadLaunches", () => {
  it("narrows the launch list to the clicked pad, and a second click clears it", () => {
    store().navigateTo("rocket", 70);
    store().showPadLaunches(1);
    expect(store().filters.pad).toBe(1);
    expect(store().selection.pad?.id).toBe(1);
    expect(stack()).toEqual(["launch-list"]);

    store().showPadLaunches(1);
    expect(store().filters.pad).toBeNull();
  });
});
