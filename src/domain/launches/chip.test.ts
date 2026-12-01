import { describe, it, expect } from "vitest";
import { getLaunchChip, isDateFixed } from "./chip";

const chipFor = (status_abbrev: string | null, status = "Display name") =>
  getLaunchChip({ status_abbrev, status });

describe("getLaunchChip", () => {
  it.each([
    ["Go", "go", "Go for launch"],
    ["TBD", "pending", "Date not fixed"],
    ["TBC", "pending", "Date not fixed"],
    ["Hold", "hold", "On hold"],
    ["In Flight", "go", "In flight"],
    ["Success", "flew", "Flew"],
    ["Deployed", "flew", "Payload deployed"],
    ["Partial Failure", "qualified", "Flew, qualified"],
    ["Failure", "lost", "Lost"],
  ])("maps %s to the %s variant", (abbrev, variant, label) => {
    expect(chipFor(abbrev)).toMatchObject({ variant, label });
  });

  it("carries the display name through for the tooltip", () => {
    expect(chipFor("Success", "Launch Successful").raw).toBe(
      "Launch Successful",
    );
  });

  it("is unrecorded without an abbreviation, whatever the name says", () => {
    expect(chipFor(null, "Launch Successful")).toEqual({
      label: "Unrecorded",
      variant: "unknown",
      raw: "Launch Successful",
    });
  });

  it("is unrecorded for an abbreviation LL2 adds later", () => {
    expect(chipFor("Scrubbed").variant).toBe("unknown");
  });

  it("has no tooltip when there is no display name either", () => {
    expect(getLaunchChip({ status_abbrev: null, status: null }).raw).toBeNull();
  });
});

describe("isDateFixed", () => {
  it("is false only while LL2 has fixed just the month", () => {
    expect(isDateFixed({ status: null, status_abbrev: "TBD" })).toBe(false);
    expect(isDateFixed({ status: null, status_abbrev: "TBC" })).toBe(false);
    expect(isDateFixed({ status: null, status_abbrev: "Go" })).toBe(true);
    expect(isDateFixed({ status: null, status_abbrev: "Success" })).toBe(true);
  });
});
