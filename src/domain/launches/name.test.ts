import { describe, expect, it } from "vitest";
import { splitLaunchName } from "./name";

describe("splitLaunchName", () => {
  it("splits vehicle from mission", () => {
    expect(splitLaunchName("Falcon 9 Block 5 | Starlink Group 12-4")).toEqual({
      vehicle: "Falcon 9 Block 5",
      mission: "Starlink Group 12-4",
    });
  });

  it("splits on the first separator only", () => {
    expect(splitLaunchName("Electron | Mission A | Part 2")).toEqual({
      vehicle: "Electron",
      mission: "Mission A | Part 2",
    });
  });

  it("trims both parts", () => {
    expect(splitLaunchName("  Soyuz 2.1b  |  Glonass-K  ")).toEqual({
      vehicle: "Soyuz 2.1b",
      mission: "Glonass-K",
    });
  });

  it.each([
    ["Apollo 11", "Apollo 11"],
    [" | Lone mission", "| Lone mission"],
    ["Vehicle only |  ", "Vehicle only |"],
    ["  Spaced  ", "Spaced"],
    ["A|B", "A|B"],
  ])("keeps %j whole", (name, mission) => {
    expect(splitLaunchName(name)).toEqual({ vehicle: null, mission });
  });
});
