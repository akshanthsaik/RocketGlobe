import { describe, expect, it } from "vitest";
import { graticuleLines } from "./graticuleLines";

describe("graticuleLines", () => {
  it.each([
    [30, 12, 5],
    [10, 36, 17],
  ])("draws at %i degrees %i meridians and %i parallels", (step, m, p) => {
    const lines = graticuleLines(step);
    expect(lines.filter((l) => l.kind === "meridian")).toHaveLength(m);
    expect(lines.filter((l) => l.kind === "parallel")).toHaveLength(p);
  });

  it("holds each line on its own degree, off the poles, parallels closed", () => {
    for (const { kind, degrees, points } of graticuleLines(30)) {
      const [first, last] = [points[0], points[points.length - 1]];
      if (kind === "meridian") {
        expect(points.every(([longitude]) => longitude === degrees)).toBe(true);
        expect(Math.abs(first[1])).toBeLessThan(90);
        expect(Math.abs(last[1])).toBeLessThan(90);
      } else {
        expect(points.every(([, latitude]) => latitude === degrees)).toBe(true);
        expect([first[0], last[0]]).toEqual([-180, 180]);
      }
    }
  });

  it("samples densely enough to follow the curve", () => {
    for (const { points } of graticuleLines(30)) {
      for (let i = 1; i < points.length; i += 1) {
        const step = Math.max(
          Math.abs(points[i][0] - points[i - 1][0]),
          Math.abs(points[i][1] - points[i - 1][1]),
        );
        expect(step).toBeLessThanOrEqual(2);
      }
    }
  });
});
