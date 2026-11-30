import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { EMPTY_LAUNCH_FILTERS } from "../../domain/launches/filters";
import { PAST, makeLaunch } from "../../test/factories";
import { resetStore, seedStore, store } from "../../test/store";
import { LaunchFilterBar } from "./LaunchFilterBar";

beforeEach(() => {
  resetStore();
  seedStore({
    launches: [
      makeLaunch({
        status_abbrev: "Success",
        status: "Launch Successful",
        net: PAST,
      }),
    ],
    launchStage: "previous",
    filters: {
      ...EMPTY_LAUNCH_FILTERS,
      status: "Launch Successful",
      orbit: "LEO",
    },
  });
});

describe("LaunchFilterBar", () => {
  it("clears a filter the new stage hides, keeping the ones still shown", () => {
    render(<LaunchFilterBar />);
    expect(screen.getByRole("combobox", { name: /^Outcome/ })).toBeTruthy();

    act(() => store().setLaunchStage("upcoming"));

    expect(screen.queryByRole("combobox", { name: /^Outcome/ })).toBeNull();
    expect(screen.getByRole("combobox", { name: /^When/ })).toBeTruthy();
    expect(store().filters).toMatchObject({ status: null, orbit: "LEO" });
  });
});
