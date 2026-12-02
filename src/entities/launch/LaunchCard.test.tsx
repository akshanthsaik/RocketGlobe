import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  makeAgency,
  makeLaunch,
  makePad,
  makeRocket,
} from "../../test/factories";
import { resetStore, seedStore } from "../../test/store";
import { LaunchCard } from "./LaunchCard";

const net = new Date(2026, 7, 30, 14, 32).toISOString();

const renderRow = (launch = makeLaunch()) => {
  resetStore();
  seedStore({
    rockets: [
      makeRocket({ id: 1, name: "Falcon 9", full_name: "Falcon 9 Block 5" }),
    ],
    agencies: [makeAgency({ id: 2, name: "SpaceX", abbrev: "SpX" })],
    pads: [makePad({ id: 3, name: "SLC-40" })],
  });
  return render(
    <LaunchCard
      launch={{ ...launch, rocket_id: 1, agency_id: 2, pad_id: 3 }}
    />,
  );
};

describe("LaunchCard", () => {
  it("titles the row with the mission and names each record once", () => {
    const { container } = renderRow(
      makeLaunch({
        name: "Falcon 9 Block 5 | Starlink Group 10-5",
        mission_name: "Starlink Group 10-5",
        net,
        status_abbrev: "Go",
      }),
    );

    expect(screen.getByRole("heading").textContent).toBe("Starlink Group 10-5");
    expect(container.querySelector(".launch-row-meta")?.textContent).toBe(
      "Falcon 9 Block 5 · SpX · SLC-40",
    );
    expect(container.textContent?.match(/Starlink/g)).toHaveLength(1);
    expect(container.querySelector(".launch-row-date")?.textContent).toBe(
      "30 Aug202614:32",
    );
  });

  it("falls back to the rocket record when the name has no vehicle", () => {
    const { container } = renderRow(makeLaunch({ name: "Sputnik 1", net }));
    expect(container.querySelector(".launch-row-meta")?.textContent).toBe(
      "Falcon 9 Block 5 · SpX · SLC-40",
    );
  });

  it("shows only the month while the date is not fixed", () => {
    const { container } = renderRow(makeLaunch({ net, status_abbrev: "TBD" }));
    expect(container.querySelector(".launch-row-date")?.textContent).toBe(
      "NET Aug2026",
    );
  });

  it("says so when there is no date", () => {
    renderRow(makeLaunch({ net: null }));
    expect(screen.getByText("No date")).toBeTruthy();
  });
});
