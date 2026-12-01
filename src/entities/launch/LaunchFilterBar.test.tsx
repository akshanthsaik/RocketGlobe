import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_LAUNCH_FILTERS } from "../../domain/launches/filters";
import { PAST, makeLaunch } from "../../test/factories";
import { resetStore, seedStore, store } from "../../test/store";
import { LaunchFilterBar } from "./LaunchFilterBar";

const toggle = () => screen.getByRole("button", { name: /^Filters/ });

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
  it("starts collapsed, counting the filters that are set", () => {
    render(<LaunchFilterBar />);
    expect(toggle().textContent).toBe("Filters · 2");
    expect(toggle().getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("expands in place to the panel it controls", () => {
    render(<LaunchFilterBar />);
    fireEvent.click(toggle());

    expect(toggle().getAttribute("aria-expanded")).toBe("true");
    const panel = document.getElementById(
      toggle().getAttribute("aria-controls") ?? "",
    );
    expect(panel?.hidden).toBe(false);
    expect(screen.getByRole("combobox", { name: /^Outcome/ })).toBeTruthy();
  });

  it("reads plain Filters when none is set", () => {
    act(() => store().clearFilters());
    render(<LaunchFilterBar />);
    expect(toggle().textContent).toBe("Filters");
  });

  it("offers Clear filters only when given a way to clear", () => {
    const onClear = vi.fn();
    const { rerender } = render(<LaunchFilterBar />);
    expect(screen.queryByRole("button", { name: "Clear filters" })).toBeNull();

    rerender(<LaunchFilterBar onClear={onClear} />);
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(onClear).toHaveBeenCalledOnce();
  });

  it("clears a filter the new stage hides, keeping the ones still shown", () => {
    render(<LaunchFilterBar />);
    fireEvent.click(toggle());
    expect(screen.getByRole("combobox", { name: /^Outcome/ })).toBeTruthy();

    act(() => store().setLaunchStage("upcoming"));

    expect(screen.queryByRole("combobox", { name: /^Outcome/ })).toBeNull();
    expect(screen.getByRole("combobox", { name: /^When/ })).toBeTruthy();
    expect(store().filters).toMatchObject({ status: null, orbit: "LEO" });
    expect(toggle().textContent).toBe("Filters · 1");
  });
});
