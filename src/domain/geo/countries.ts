const DEFAULT_COUNTRY_LABEL = "WORLD";

const ALPHA3_TO_ALPHA2: Record<string, string> = {
  USA: "US",
  RUS: "RU",
  CHN: "CN",
  IND: "IN",
  JPN: "JP",
  KOR: "KR",
  PRK: "KP",
  IRN: "IR",
  ISR: "IL",
  NZL: "NZ",
  GBR: "GB",
  FRA: "FR",
  DEU: "DE",
  ITA: "IT",
  ESP: "ES",
  AUS: "AU",
  CAN: "CA",
  BRA: "BR",
  MEX: "MX",
  ARG: "AR",
  ZAF: "ZA",
  UKR: "UA",
  KAZ: "KZ",
  UAE: "AE",
  ARE: "AE",
  SAU: "SA",
  TUR: "TR",
  SWE: "SE",
  NOR: "NO",
  FIN: "FI",
  DNK: "DK",
  NLD: "NL",
  BEL: "BE",
  CHE: "CH",
  AUT: "AT",
  CZE: "CZ",
  SVK: "SK",
  HUN: "HU",
  ROU: "RO",
  BGR: "BG",
  GRC: "GR",
  PRT: "PT",
  IRL: "IE",
  ISL: "IS",
  CHL: "CL",
  COL: "CO",
  PER: "PE",
  VEN: "VE",
  EGY: "EG",
  DZA: "DZ",
  MAR: "MA",
  TUN: "TN",
  QAT: "QA",
  KWT: "KW",
  OMN: "OM",
  PAK: "PK",
  IDN: "ID",
  THA: "TH",
  MYS: "MY",
  SGP: "SG",
  VNM: "VN",
  PHL: "PH",
  NGA: "NG",
  KEN: "KE",
  ETH: "ET",
};

/** Alpha-2 code from an alpha-2 or alpha-3 input, or null if unknown. */
export function normalizeCountryCode(
  countryCode?: string | null,
): string | null {
  if (!countryCode) return null;
  const cleaned = countryCode.trim().toUpperCase();
  const alphaOnly = cleaned.replace(/[^A-Z]/g, "");
  if (!alphaOnly) return null;
  if (alphaOnly === "UK") return "GB";
  if (alphaOnly.length === 2) return alphaOnly;
  if (alphaOnly.length === 3) return ALPHA3_TO_ALPHA2[alphaOnly] || null;
  return null;
}

/**
 * The alpha-2 code as text. Flag emoji are deliberately not used: Windows
 * ships no flag glyphs, so they render as two boxed letters.
 */
export function getCountryLabel(countryCode?: string | null): string {
  const normalized = normalizeCountryCode(countryCode);
  if (!normalized || normalized.length !== 2) return DEFAULT_COUNTRY_LABEL;
  return normalized;
}
