import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { makeLaunch, makePad } from "../../test/factories";
import { resetStore, seedStore, store } from "../../test/store";
import { Breadcrumbs } from "./Breadcrumbs";

const pad = makePad({ id: 1, name: "LC-39A" });

const trail = () =>
  screen.queryAllByRole("button").map((button) => button.textContent);

beforeEach(() => {
  resetStore();
  seedStore({ pads: [pad] });
});

describe("Breadcrumbs", () => {
  it("names the pads root once a pad is opened from the list", () => {
    store().setGlobeMode("pads");
    store().navigateTo("pad", pad.id);
    render(<Breadcrumbs />);
    expect(trail()).toEqual(["Pads", "LC-39A"]);
  });

  it("shows a globe-focused pad in the root slot itself", () => {
    store().setGlobeMode("pads");
    store().focus("pad", pad.id);
    render(<Breadcrumbs />);
    expect(trail()).toEqual(["LC-39A"]);
  });

  it("roots launches mode in the launch list", () => {
    store().selectLaunch(makeLaunch({ name: "Falcon 9 | Starlink" }));
    render(<Breadcrumbs />);
    expect(trail()).toEqual(["Launches", "Falcon 9 | Starlink"]);
  });
});
