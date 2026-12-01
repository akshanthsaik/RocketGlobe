import { describe, expect, it } from "vitest";
import {
  AGENCY_MARKER_STYLE,
  hoveredMarkerStyle,
  padMarkerStyle,
} from "./markerStyle";
import { PAD_TIERS } from "./padTiers";
import { PALETTE } from "./palette";

describe("padMarkerStyle", () => {
  it("takes its size and fill straight from the pad tier", () => {
    for (const tier of PAD_TIERS) {
      const style = padMarkerStyle(tier.min);
      expect(style.pixelSize).toBe(tier.size);
      expect(style.fill).toBe(tier.fill);
    }
  });

  it("leaves the never-flown tier unfilled but outlined", () => {
    const style = padMarkerStyle(0);
    expect(style.fill).toBeNull();
    expect(style.outlineWidth).toBeGreaterThan(0);
  });

  it("outlines filled tiers against the water tone", () => {
    expect(padMarkerStyle(500).outline).toBe(PALETTE.water);
  });
});

describe("hoveredMarkerStyle", () => {
  it("is strictly larger than the base at every pad tier", () => {
    for (const tier of PAD_TIERS) {
      const base = padMarkerStyle(tier.min);
      expect(hoveredMarkerStyle(base).pixelSize).toBeGreaterThan(
        base.pixelSize,
      );
    }
  });

  it("keeps the never-flown tier unfilled", () => {
    expect(hoveredMarkerStyle(padMarkerStyle(0)).fill).toBeNull();
  });

  it("keeps each tier's own fill rather than flattening the ramp", () => {
    const quiet = padMarkerStyle(5);
    const busy = padMarkerStyle(500);
    expect(hoveredMarkerStyle(quiet).fill).toBe(quiet.fill);
    expect(hoveredMarkerStyle(busy).fill).toBe(busy.fill);
    expect(hoveredMarkerStyle(quiet).fill).not.toBe(
      hoveredMarkerStyle(busy).fill,
    );
  });

  it("brightens the outline so the ring reads on any tier", () => {
    const hovered = hoveredMarkerStyle(padMarkerStyle(30));
    expect(hovered.outline).toBe("#ffffff");
    expect(hovered.outlineAlpha).toBe(1);
    expect(hovered.outlineWidth).toBeGreaterThan(
      padMarkerStyle(30).outlineWidth,
    );
  });

  it("applies to agency markers too", () => {
    const hovered = hoveredMarkerStyle(AGENCY_MARKER_STYLE);
    expect(hovered.pixelSize).toBeGreaterThan(AGENCY_MARKER_STYLE.pixelSize);
  });

  it("does not mutate the style it is given", () => {
    const base = padMarkerStyle(30);
    const before = { ...base };
    hoveredMarkerStyle(base);
    expect(base).toEqual(before);
  });
});
