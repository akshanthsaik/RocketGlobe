import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RocketList } from "../../entities/rocket/RocketList";
import { makeLaunch, makeRocket } from "../../test/factories";
import { resetStore, seedStore, store } from "../../test/store";

const rockets = [
  makeRocket({ id: 1, name: "Atlas V", family: "Atlas", is_active: true }),
  makeRocket({ id: 2, name: "Saturn V", is_active: false }),
  makeRocket({ id: 3, name: "Falcon 9", full_name: "Falcon 9 Block 5" }),
];
// Falcon 9 x3, Saturn V x2, Atlas V x1.
const launches = [3, 3, 3, 2, 2, 1, null].map((rocket_id) =>
  makeLaunch({ rocket_id }),
);

/** Row names in display order, as their accessible labels give them. */
const rows = () =>
  screen
    .queryAllByRole("button", { name: /^Open details for / })
    .map((row) =>
      row.getAttribute("aria-label")?.replace("Open details for ", ""),
    );

const count = () => document.querySelector(".result-count")?.textContent;

beforeEach(() => {
  vi.useFakeTimers();
  resetStore();
  seedStore({ rockets, launches });
  render(<RocketList />);
});

describe("EntityListView (rockets)", () => {
  it("lists every rocket, busiest first, with its launch count", () => {
    expect(rows()).toEqual(["Falcon 9 Block 5", "Saturn V", "Atlas V"]);
    expect(count()).toBe("3 of 3 rockets");
  });

  it("sorts by name on request", () => {
    fireEvent.click(screen.getByRole("button", { name: "By name" }));
    expect(rows()).toEqual(["Atlas V", "Falcon 9 Block 5", "Saturn V"]);
  });

  it.each([
    ["the name", "saturn", ["Saturn V"]],
    ["the full name", "block 5", ["Falcon 9 Block 5"]],
    ["nothing", "soyuz", []],
  ])("searches %s once typing pauses", (_, query, expected) => {
    fireEvent.change(screen.getByRole("textbox"), { target: { value: query } });
    expect(rows()).toHaveLength(3);

    act(() => vi.advanceTimersByTime(200));
    expect(rows()).toEqual(expected);
    expect(count()).toBe(`${expected.length} of ${expected.length} rockets`);
    expect(store().entitySearch.rocket).toBe(query);
    expect(Boolean(screen.queryByText(`No rockets match “${query}”.`))).toBe(
      expected.length === 0,
    );
  });

  it("clears a search that matched nothing", () => {
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "soyuz" },
    });
    act(() => vi.advanceTimersByTime(200));

    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(rows()).toHaveLength(3);
    expect(screen.getByRole("textbox")).toHaveProperty("value", "");
    expect(store().entitySearch.rocket).toBe("");
  });

  it("names the chip when it leaves nothing to show", () => {
    act(() =>
      seedStore({ rockets: rockets.filter((r) => r.is_active), launches }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Retired" }));
    expect(
      screen.getByText("No retired rockets in the local copy."),
    ).toBeTruthy();
  });

  it.each([
    ["Retired", ["Saturn V"]],
    ["Active", ["Falcon 9 Block 5", "Atlas V"]],
    ["All", ["Falcon 9 Block 5", "Saturn V", "Atlas V"]],
  ])("narrows to the %s chip", (chip, expected) => {
    fireEvent.click(screen.getByRole("button", { name: "Retired" }));
    fireEvent.click(screen.getByRole("button", { name: chip }));
    expect(rows()).toEqual(expected);
  });

  it("opens a rocket's detail when its row is clicked", () => {
    fireEvent.click(
      screen.getByRole("button", { name: "Open details for Saturn V" }),
    );
    expect(store().selection.rocket?.id).toBe(2);
    expect(store().sidebarViewStack.at(-1)).toMatchObject({
      type: "detail",
      kind: "rocket",
      data: { id: 2 },
    });
  });
});
