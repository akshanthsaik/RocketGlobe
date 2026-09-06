import { describe, expect, it } from "vitest";
import { ringsForHierarchy, type PositionLike } from "./countryBorders";

const p = (x: number, y: number, z = 0): PositionLike => ({ x, y, z });

const SQUARE = [p(0, 0), p(1, 0), p(1, 1), p(0, 1)];

describe("ringsForHierarchy", () => {
  it("closes an open ring by repeating its first vertex", () => {
    const [ring] = ringsForHierarchy({ positions: SQUARE });
    expect(ring).toHaveLength(SQUARE.length + 1);
    expect(ring[ring.length - 1]).toEqual(ring[0]);
  });

  it("does not double the closing vertex of an already-closed ring", () => {
    // GeoJSON rings arrive closed by specification, which is the common case.
    const closed = [...SQUARE, p(0, 0)];
    const [ring] = ringsForHierarchy({ positions: closed });
    expect(ring).toHaveLength(closed.length);
    expect(ring[ring.length - 1]).toEqual(ring[0]);
  });

  it("gives every hole its own ring", () => {
    const rings = ringsForHierarchy({
      positions: SQUARE,
      holes: [
        { positions: [p(0.2, 0.2), p(0.4, 0.2), p(0.4, 0.4)] },
        { positions: [p(0.6, 0.6), p(0.8, 0.6), p(0.8, 0.8)] },
      ],
    });
    expect(rings).toHaveLength(3);
  });

  it("follows islands nested inside holes", () => {
    const rings = ringsForHierarchy({
      positions: SQUARE,
      holes: [
        {
          positions: [p(0.2, 0.2), p(0.8, 0.2), p(0.8, 0.8)],
          holes: [{ positions: [p(0.4, 0.4), p(0.5, 0.4), p(0.5, 0.5)] }],
        },
      ],
    });
    expect(rings).toHaveLength(3);
  });

  it("drops degenerate rings rather than drawing a stray line", () => {
    expect(ringsForHierarchy({ positions: [p(0, 0), p(1, 1)] })).toEqual([]);
    expect(ringsForHierarchy({ positions: [] })).toEqual([]);
    // Three positions that are already closed enclose nothing.
    expect(
      ringsForHierarchy({ positions: [p(0, 0), p(1, 1), p(0, 0)] }),
    ).toEqual([]);
  });

  it("returns nothing for a missing hierarchy", () => {
    expect(ringsForHierarchy(null)).toEqual([]);
    expect(ringsForHierarchy(undefined)).toEqual([]);
    expect(ringsForHierarchy({})).toEqual([]);
  });

  it("does not mutate the positions it is given", () => {
    const positions = [...SQUARE];
    ringsForHierarchy({ positions });
    expect(positions).toHaveLength(SQUARE.length);
  });
});
