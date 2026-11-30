import { describe, it, expect } from "vitest";
import { renderHook } from "@testing-library/react";
import { makeLaunch } from "../test/factories";
import { useEntityLaunchCounts } from "./useEntityLaunchCounts";

describe("useEntityLaunchCounts", () => {
  it("counts launches per entity id, skipping nulls", () => {
    const launches = [10, 10, 20, null].map((pad_id) => makeLaunch({ pad_id }));
    const { result } = renderHook(() =>
      useEntityLaunchCounts(launches, "pad_id"),
    );
    expect(result.current.get(10)).toBe(2);
    expect(result.current.get(20)).toBe(1);
    expect(result.current.size).toBe(2);
  });
});
