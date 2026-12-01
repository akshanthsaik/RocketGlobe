export interface GraticuleLine {
  kind: "meridian" | "parallel";
  /** The longitude of a meridian or the latitude of a parallel. */
  degrees: number;
  /** [longitude, latitude] pairs. */
  points: [number, number][];
}

/** Densify so each segment stays short enough to follow the curve. */
const SAMPLE_DEGREES = 2;

function range(from: number, to: number, step: number): number[] {
  const values = [];
  for (let value = from; value <= to + 1e-9; value += step) values.push(value);
  return values;
}

/**
 * Meridians and parallels every `stepDegrees`. Meridians stop short of the
 * poles, where they would converge into a knot; parallels close on themselves.
 */
export function graticuleLines(stepDegrees: number): GraticuleLine[] {
  const poleLimit = 90 - stepDegrees / 2;

  const meridians = range(-180, 180 - stepDegrees, stepDegrees).map(
    (longitude): GraticuleLine => ({
      kind: "meridian",
      degrees: longitude,
      points: range(-poleLimit, poleLimit, SAMPLE_DEGREES).map((latitude) => [
        longitude,
        latitude,
      ]),
    }),
  );

  const parallels = range(-90 + stepDegrees, 90 - stepDegrees, stepDegrees).map(
    (latitude): GraticuleLine => ({
      kind: "parallel",
      degrees: latitude,
      points: range(-180, 180, SAMPLE_DEGREES).map((longitude) => [
        longitude,
        latitude,
      ]),
    }),
  );

  return [...meridians, ...parallels];
}
