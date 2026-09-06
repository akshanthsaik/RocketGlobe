// src/components/Globe/padTiers.ts

/**
 * The pad-activity ramp, shared by the Cesium marker styling and the Legend so
 * the swatches and the globe cannot drift apart.
 *
 * The last tier is unfilled: a never-flown pad is an outline with nothing
 * inside it, so the quietest thing on the globe does not read as the loudest.
 */
export const PAD_TIERS = [
  { min: 101, label: "100 or more", fill: "#ff563c", size: 20 },
  { min: 51, label: "50 to 99", fill: "#ec3013", size: 16 },
  { min: 21, label: "20 to 49", fill: "#ae1800", size: 13 },
  { min: 1, label: "1 to 19", fill: "#7c1405", size: 10 },
  { min: 0, label: "Never flown", fill: null, size: 8 },
] as const;

type PadTier = (typeof PAD_TIERS)[number];

export function tierFor(launchCount: number): PadTier {
  return (
    PAD_TIERS.find((tier) => launchCount >= tier.min) ??
    PAD_TIERS[PAD_TIERS.length - 1]
  );
}

/**
 * Country shading in Agencies mode: how many agencies are headquartered in that
 * country. Shared by Globe.tsx's fill colour and the Legend.
 *
 * Reuses PAD_TIERS' accent colours so the two shadings read as one system, with
 * its own buckets because agencies per country and launches per pad are
 * different quantities on different scales.
 */
export const AGENCY_COUNTRY_TIERS = [
  { min: 21, label: "20 or more", fill: "#ff563c" },
  { min: 11, label: "11 to 20", fill: "#ec3013" },
  { min: 6, label: "6 to 10", fill: "#ae1800" },
  { min: 1, label: "1 to 5", fill: "#7c1405" },
] as const;

type AgencyCountryTier = (typeof AGENCY_COUNTRY_TIERS)[number];

export function agencyCountryTierFor(count: number): AgencyCountryTier {
  return (
    AGENCY_COUNTRY_TIERS.find((tier) => count >= tier.min) ??
    AGENCY_COUNTRY_TIERS[AGENCY_COUNTRY_TIERS.length - 1]
  );
}
