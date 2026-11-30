import { describe, expect, it } from "vitest";
import { getCountryLabel, normalizeCountryCode } from "./countries";

describe("country codes", () => {
  it.each<[string | null, string | null, string]>([
    ["US", "US", "US"],
    ["usa", "US", "US"],
    [" GBR ", "GB", "GB"],
    // LL2 uses the non-ISO "UK" for the United Kingdom.
    ["UK", "GB", "GB"],
    ["U.S.", "US", "US"],
    ["ZZZ", null, "WORLD"],
    ["ABCD", null, "WORLD"],
    ["123", null, "WORLD"],
    [null, null, "WORLD"],
  ])("%j normalizes to %j and labels as %s", (input, code, label) => {
    expect(normalizeCountryCode(input)).toBe(code);
    expect(getCountryLabel(input)).toBe(label);
  });
});
