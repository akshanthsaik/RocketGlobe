import { normalizeCountryCode } from "../domain/geo/countries";

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });

/** The non-empty strings, in order. */
export const compact = (values: (string | null | undefined)[]): string[] =>
  values.filter((value): value is string => Boolean(value?.trim()));

/** "United States" for "USA" or "US"; null for a code that isn't one country. */
export function countryName(code?: string | null): string | null {
  const alpha2 = normalizeCountryCode(code);
  if (!alpha2) return null;
  try {
    return regionNames.of(alpha2) ?? null;
  } catch {
    return null;
  }
}

/** The raw code, its alpha-2 form and the English name, so any of them finds it. */
export const countryTerms = (code?: string | null): string[] =>
  compact([code, normalizeCountryCode(code), countryName(code)]);
