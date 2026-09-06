// src/components/Globe/countryBorders.ts

/**
 * Country borders as closed rings, extracted from a polygon hierarchy.
 *
 * Borders are polylines rather than `polygon.outline`, because CesiumJS ignores
 * `outlineWidth` on all major Windows browsers (CesiumGS/cesium#40); polylines
 * are screen-space quads and honour their width everywhere. This turns each
 * polygon into the rings those polylines need.
 *
 * Cesium-free, so it is unit tested with plain objects rather than a viewer.
 */

/** Structurally a `Cesium.Cartesian3`, without importing Cesium for it. */
export interface PositionLike {
  x: number;
  y: number;
  z: number;
}

/**
 * Structurally a `Cesium.PolygonHierarchy`. Generic in the position type so a
 * caller holding real `Cesium.Cartesian3`s gets them back unwidened.
 */
export interface HierarchyLike<T extends PositionLike = PositionLike> {
  positions?: T[];
  holes?: HierarchyLike<T>[];
}

function samePosition(a: PositionLike, b: PositionLike): boolean {
  return a.x === b.x && a.y === b.y && a.z === b.z;
}

/**
 * A ring needs three distinct vertices to enclose anything. Natural Earth's
 * 1:110m simplification contains degenerate rings, which would otherwise draw
 * as stray lines across the map.
 */
function closeRing<T extends PositionLike>(positions: T[]): T[] | null {
  if (positions.length < 3) return null;

  const first = positions[0];
  const last = positions[positions.length - 1];

  // GeoJSON rings are closed by specification, so most already carry the
  // closing vertex; appending unconditionally would double it.
  const ring: T[] = samePosition(first, last)
    ? [...positions]
    : [...positions, first];

  return ring.length < 4 ? null : ring;
}

/**
 * Every ring in a hierarchy: the outer ring, then each hole, recursively — a
 * hole can contain an island, which needs its own border.
 */
export function ringsForHierarchy<T extends PositionLike>(
  hierarchy: HierarchyLike<T> | null | undefined,
): T[][] {
  if (!hierarchy) return [];

  const rings: T[][] = [];

  const outer = hierarchy.positions ? closeRing(hierarchy.positions) : null;
  if (outer) rings.push(outer);

  for (const hole of hierarchy.holes ?? []) {
    rings.push(...ringsForHierarchy(hole));
  }

  return rings;
}
