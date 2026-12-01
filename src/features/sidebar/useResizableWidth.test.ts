import { describe, expect, it } from "vitest";
import { widthFraction } from "./useResizableWidth";

describe("widthFraction", () => {
  it("keeps the dragged edge as a share of the window", () => {
    expect(widthFraction(400, 1600)).toBe(0.25);
  });

  it("never goes below the minimum or past half the window", () => {
    expect(widthFraction(100, 1600)).toBe(280 / 1600);
    expect(widthFraction(1200, 1600)).toBe(0.5);
  });
});
