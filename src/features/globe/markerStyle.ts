import { tierFor } from "./padTiers";
import { PALETTE } from "./palette";

/**
 * How a globe marker is drawn, in plain CSS colours and pixel counts.
 *
 * Cesium-free so it can be unit tested; layers/markers.ts converts it to
 * Cesium colours.
 */
export interface MarkerStyle {
  pixelSize: number;
  /** `null` means unfilled: the never-flown pad tier is an outline only. */
  fill: string | null;
  fillAlpha: number;
  outline: string;
  outlineAlpha: number;
  outlineWidth: number;
}

export function padMarkerStyle(launchCount: number): MarkerStyle {
  const tier = tierFor(launchCount);
  const filled = tier.fill !== null;

  return {
    pixelSize: tier.size,
    fill: tier.fill,
    fillAlpha: filled ? 0.95 : 0,
    // Filled tiers are outlined in the water tone, so they read as cut out of
    // it; the never-flown tier has no fill, so its outline is all there is.
    outline: filled ? PALETTE.water : PALETTE.outlineUnfilled,
    outlineAlpha: filled ? 0.85 : 0.9,
    outlineWidth: 2,
  };
}

/**
 * Agencies sit at the centroid of the pads they have flown from — a derived
 * point, not a real place — so they carry no activity ramp: one neutral marker,
 * with the name doing the work.
 */
export const AGENCY_MARKER_STYLE: MarkerStyle = {
  pixelSize: 14,
  fill: PALETTE.white,
  fillAlpha: 0.85,
  outline: PALETTE.black,
  outlineAlpha: 0.45,
  outlineWidth: 2,
};

/** Added to the base diameter on hover. */
const HOVER_SIZE_BONUS = 6;

export function hoveredMarkerStyle(base: MarkerStyle): MarkerStyle {
  return {
    ...base,
    pixelSize: base.pixelSize + HOVER_SIZE_BONUS,
    // White, not the accent, which means selection. The size bonus carries
    // the hover on the near-white loudest tier.
    outline: PALETTE.white,
    outlineAlpha: 1,
    outlineWidth: 3,
  };
}
