// src/components/Globe/markerStyle.ts
import { tierFor } from "./padTiers";

/**
 * How a globe marker is drawn, in plain CSS colours and pixel counts.
 *
 * Cesium-free, so the base and hover ramps are unit tested without a viewer.
 * `Globe.tsx` does the single conversion into `Cesium.Color`.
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

/** Outline for the never-flown tier, which has no fill to sit against. */
const UNFILLED_OUTLINE = "#605d5d";
/** Outline for filled tiers: the water tone, so markers read as cut out of it. */
const FILLED_OUTLINE = "#201e1d";

export function padMarkerStyle(launchCount: number): MarkerStyle {
  const tier = tierFor(launchCount);

  if (tier.fill === null) {
    return {
      pixelSize: tier.size,
      fill: null,
      fillAlpha: 0,
      outline: UNFILLED_OUTLINE,
      outlineAlpha: 0.9,
      outlineWidth: 2,
    };
  }

  return {
    pixelSize: tier.size,
    fill: tier.fill,
    fillAlpha: 0.95,
    outline: FILLED_OUTLINE,
    outlineAlpha: 0.85,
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
  fill: "#ffffff",
  fillAlpha: 0.85,
  outline: "#000000",
  outlineAlpha: 0.45,
  outlineWidth: 2,
};

/** Added to the base diameter on hover. */
const HOVER_SIZE_BONUS = 6;
/**
 * White rather than an accent colour: the accent ramp carries activity, so
 * reusing it would make the loudest tier indistinguishable from a hovered quiet
 * one. White also reads on the unfilled tier, which has no fill to brighten.
 */
const HOVER_OUTLINE = "#ffffff";

export function hoveredMarkerStyle(base: MarkerStyle): MarkerStyle {
  return {
    ...base,
    pixelSize: base.pixelSize + HOVER_SIZE_BONUS,
    outline: HOVER_OUTLINE,
    outlineAlpha: 1,
    outlineWidth: 3,
  };
}
