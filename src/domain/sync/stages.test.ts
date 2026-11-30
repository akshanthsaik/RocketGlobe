import { describe, it, expect } from "vitest";
import { makeSyncRun } from "../../test/factories";
import { deriveStages } from "./stages";

/** Stage name to "state: detail", which is what each progress cell shows. */
const cells = (overrides: Parameters<typeof makeSyncRun>[0]) =>
  Object.fromEntries(
    deriveStages(makeSyncRun(overrides)).map((s) => [
      s.name,
      `${s.state}: ${s.detail}`,
    ]),
  );

describe("deriveStages", () => {
  it("follows the backend's sync order", () => {
    expect(deriveStages(makeSyncRun()).map((s) => s.name)).toEqual([
      "launches",
      "agencies",
      "pads",
      "rockets",
    ]);
  });

  it("splits the sequence around the running resource", () => {
    expect(
      cells({ current_resource: "pads", stats: { launches: 40, pads: 3 } }),
    ).toEqual({
      launches: "done: 40 updated",
      agencies: "done: Done",
      pads: "active: 3 so far",
      rockets: "pending: Waiting",
    });
  });

  it("marks everything done once the run is no longer active", () => {
    expect(
      cells({
        is_active: false,
        status: "success",
        current_resource: "pads",
        stats: { launches: 210, agencies: 0, pads: 7 },
      }),
    ).toEqual({
      launches: "done: 210 updated",
      agencies: "done: No changes",
      pads: "done: 7 updated",
      rockets: "done: Done",
    });
  });

  it.each([
    ["the bare name", "agencies"],
    // The worker writes entries like "launches:rate_limit_cooldown".
    ["a reason suffix", "agencies:rate_limit_cooldown"],
    ["a budget skip", "agencies:budget"],
  ])("reports a skip recorded with %s as already current", (_, entry) => {
    expect(
      cells({ current_resource: "pads", stats: { _skipped: [entry] } })
        .agencies,
    ).toBe("skipped: Already current");
  });

  it("prefers rate-limited over skipped, with the retry window", () => {
    // A rate-limited resource is also written to _skipped, and the throttle is
    // the actionable half of that pair.
    expect(
      cells({
        stats: {
          _skipped: ["launches:rate_limited"],
          _rate_limited: { launches: 300, pads: 45 },
        },
      }),
    ).toMatchObject({
      launches: "blocked: Retry in 5 min",
      pads: "blocked: Retry in 45s",
    });
  });

  it("rounds a fractional wait up", () => {
    expect(cells({ stats: { _rate_limited: { pads: 45.5 } } }).pads).toBe(
      "blocked: Retry in 46s",
    );
  });

  it.each([
    ["a queued run", { status: "queued" }],
    ["a null stats payload", { stats: null }],
    ["an unknown current resource", { current_resource: "astronauts" }],
  ])("treats %s as all pending", (_, overrides) => {
    expect(deriveStages(makeSyncRun(overrides)).map((s) => s.state)).toEqual([
      "pending",
      "pending",
      "pending",
      "pending",
    ]);
  });

  it("says working until the active resource reports a count", () => {
    expect(cells({ current_resource: "launches" }).launches).toBe(
      "active: Working",
    );
  });
});
