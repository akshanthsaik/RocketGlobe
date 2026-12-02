import { PALETTE } from "./palette";

const [LOUDEST, LOUD, QUIET, QUIETEST] = PALETTE.ramp;

/**
 * The pad-activity ramp, shared by the Cesium marker styling and the Legend so
 * the swatches and the globe cannot drift apart.
 *
 * The last tier is unfilled: a never-flown pad is an outline with nothing
 * inside it, so the quietest thing on the globe does not read as the loudest.
 */
export const PAD_TIERS = [
  { min: 101, label: "100 or more", fill: LOUDEST, size: 20 },
  { min: 51, label: "50 to 99", fill: LOUD, size: 16 },
  { min: 21, label: "20 to 49", fill: QUIET, size: 13 },
  { min: 1, label: "1 to 19", fill: QUIETEST, size: 10 },
  { min: 0, label: "Never flown", fill: null, size: 8 },
] as const;

/** The first tier `count` reaches, else the quietest. */
function findTier<T extends { min: number }>(
  tiers: readonly T[],
  count: number,
) {
  return tiers.find((tier) => count >= tier.min) ?? tiers[tiers.length - 1];
}

export const tierFor = (launchCount: number) =>
  findTier(PAD_TIERS, launchCount);

/**
 * Agencies mode country shading: agencies headquartered per country. Same
 * colours as PAD_TIERS so the two read as one system, with its own buckets
 * because the quantities are on different scales.
 */
export const AGENCY_COUNTRY_TIERS = [
  { min: 21, label: "20 or more", fill: LOUDEST },
  { min: 11, label: "11 to 20", fill: LOUD },
  { min: 6, label: "6 to 10", fill: QUIET },
  { min: 1, label: "1 to 5", fill: QUIETEST },
] as const;

export const agencyCountryTierFor = (count: number) =>
  findTier(AGENCY_COUNTRY_TIERS, count);
