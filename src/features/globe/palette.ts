/**
 * Colours drawn on the WebGL canvas, which cannot read CSS variables. This is
 * the canvas counterpart of styles/theme.css; the comment on each entry names
 * the matching token where one exists.
 *
 * With lighting off the globe reads as a sphere only while space (the
 * --color-bg-well gradient in Globe.css), water and land stay clearly
 * separated in value.
 */
export const PALETTE = {
  water: "#1a1817",
  land: "#33302e",
  border: "#8d8886",
  /** --color-accent-400. A border around a country that has agencies. */
  borderActive: "#ff9783",
  /** --color-neutral-700. Outline of a marker with no fill. */
  outlineUnfilled: "#605d5d",
  white: "#ffffff",
  black: "#000000",
  /** Activity ramp, loudest first: accent-500, between 500 and 600, accent-700, accent-800. */
  ramp: ["#ff563c", "#ec3013", "#ae1800", "#7c1405"],
} as const;
