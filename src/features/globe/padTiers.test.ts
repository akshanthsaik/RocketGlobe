import { describe, it, expect } from "vitest";
import { AGENCY_COUNTRY_TIERS, PAD_TIERS, tierFor } from "./padTiers";

/** WCAG relative luminance of a #rrggbb colour. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

describe("tierFor", () => {
  it("keeps the original boundaries", () => {
    // The thresholds were > 100 / > 50 / > 20 / > 0 before being rewritten as
    // inclusive minimums; the edges have to land the same way.
    expect(tierFor(101).label).toBe("100 or more");
    expect(tierFor(100).label).toBe("50 to 99");
    expect(tierFor(51).label).toBe("50 to 99");
    expect(tierFor(50).label).toBe("20 to 49");
    expect(tierFor(21).label).toBe("20 to 49");
    expect(tierFor(20).label).toBe("1 to 19");
    expect(tierFor(1).label).toBe("1 to 19");
    expect(tierFor(0).label).toBe("Never flown");
  });

  it("leaves the never-flown tier unfilled", () => {
    // A filled never-flown pad would read as the loudest thing on the globe.
    expect(tierFor(0).fill).toBeNull();
    expect(tierFor(1).fill).not.toBeNull();
  });

  it("gets quieter and smaller as activity falls", () => {
    const sizes = PAD_TIERS.map((tier) => tier.size);
    const descending = [...sizes].sort((a, b) => b - a);
    expect(sizes).toEqual(descending);
  });

  it("never returns undefined for a negative or absurd count", () => {
    expect(tierFor(-5).label).toBe("Never flown");
    expect(tierFor(1_000_000).label).toBe("100 or more");
  });
});

describe("activity ramp", () => {
  const fills = PAD_TIERS.flatMap((tier) => (tier.fill ? [tier.fill] : []));

  it("is brightest for the busiest tier and dims as activity falls", () => {
    const values = fills.map(luminance);
    expect(values).toEqual([...values].sort((a, b) => b - a));
    expect(new Set(values).size).toBe(values.length);
  });

  it("shades agency countries with the same ramp as the pads", () => {
    expect(AGENCY_COUNTRY_TIERS.map((tier) => tier.fill)).toEqual(fills);
  });
});
