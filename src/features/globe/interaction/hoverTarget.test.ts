import { describe, expect, it } from "vitest";
import {
  entityIdForHoverTarget,
  hoverTargetFromPick,
  hoverTargetsEqual,
} from "./hoverTarget";

/** Stands in for a Cesium `PropertyBag`, whose entries are `Property` objects. */
function propertyBag(values: Record<string, unknown>) {
  const bag: Record<string, { getValue: () => unknown }> = {};
  for (const [key, value] of Object.entries(values)) {
    bag[key] = { getValue: () => value };
  }
  return bag;
}

/** Stands in for a `scene.pick` result, which is `{ primitive, id: Entity }`. */
function pick(properties: Record<string, unknown> | undefined) {
  return {
    primitive: {},
    id: { properties: properties && propertyBag(properties) },
  };
}

describe("hoverTargetFromPick", () => {
  it("reads a pad marker", () => {
    expect(
      hoverTargetFromPick(
        pick({ type: "pad", padId: 12, padName: "LC-39A", launchCount: 91 }),
      ),
    ).toEqual({ kind: "pad", id: 12, name: "LC-39A" });
  });

  it("reads an agency marker", () => {
    expect(
      hoverTargetFromPick(
        pick({ type: "agency", agencyId: 3, agencyName: "NASA" }),
      ),
    ).toEqual({ kind: "agency", id: 3, name: "NASA" });
  });

  it("ignores a country polygon, which carries no type", () => {
    expect(hoverTargetFromPick(pick({ ISO_A2: "FR" }))).toBeNull();
  });

  it("ignores empty space and malformed picks", () => {
    expect(hoverTargetFromPick(undefined)).toBeNull();
    expect(hoverTargetFromPick(null)).toBeNull();
    expect(hoverTargetFromPick({})).toBeNull();
    expect(hoverTargetFromPick(pick(undefined))).toBeNull();
  });

  it("refuses a marker whose id is missing or not a number", () => {
    expect(
      hoverTargetFromPick(pick({ type: "pad", padName: "LC-39A" })),
    ).toBeNull();
    expect(hoverTargetFromPick(pick({ type: "pad", padId: "12" }))).toBeNull();
  });

  it("falls back to an empty name rather than dropping the target", () => {
    expect(hoverTargetFromPick(pick({ type: "pad", padId: 12 }))).toEqual({
      kind: "pad",
      id: 12,
      name: "",
    });
  });
});

describe("hoverTargetsEqual", () => {
  it("treats a re-pick of the same marker as unchanged", () => {
    // This is what stops every mouse pixel from restyling and re-rendering.
    const a = hoverTargetFromPick(
      pick({ type: "pad", padId: 12, padName: "LC-39A" }),
    );
    const b = hoverTargetFromPick(
      pick({ type: "pad", padId: 12, padName: "LC-39A" }),
    );
    expect(a).not.toBe(b);
    expect(hoverTargetsEqual(a, b)).toBe(true);
  });

  it("separates different ids, different kinds, and null", () => {
    const pad = { kind: "pad", id: 1, name: "a" } as const;
    expect(hoverTargetsEqual(pad, { kind: "pad", id: 2, name: "a" })).toBe(
      false,
    );
    expect(hoverTargetsEqual(pad, { kind: "agency", id: 1, name: "a" })).toBe(
      false,
    );
    expect(hoverTargetsEqual(pad, null)).toBe(false);
    expect(hoverTargetsEqual(null, null)).toBe(true);
  });
});

describe("entityIdForHoverTarget", () => {
  it("matches the ids syncPads and syncAgencies assign", () => {
    expect(entityIdForHoverTarget({ kind: "pad", id: 12, name: "" })).toBe(
      "pad-12",
    );
    expect(entityIdForHoverTarget({ kind: "agency", id: 3, name: "" })).toBe(
      "agency-3",
    );
  });
});
