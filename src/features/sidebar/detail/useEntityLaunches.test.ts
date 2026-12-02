import { describe, it, expect } from "vitest";
import { renderHook } from "@testing-library/react";
import { daysFromNow, makeLaunch } from "../../../test/factories";
import { resetStore, seedStore } from "../../../test/store";
import { useEntityLaunches } from "./useEntityLaunches";

describe("useEntityLaunches", () => {
  it("splits an entity's launches, newest first, into upcoming and past", () => {
    resetStore();
    seedStore({
      launches: [
        makeLaunch({ id: 1, pad_id: 5, net: daysFromNow(1) }),
        makeLaunch({ id: 2, pad_id: 5, net: daysFromNow(-1) }),
        makeLaunch({ id: 3, pad_id: 99, net: daysFromNow(1) }),
        makeLaunch({ id: 4, pad_id: 5, net: daysFromNow(9) }),
        // Undated: one of the entity's launches, but in neither run.
        makeLaunch({ id: 5, pad_id: 5, net: null }),
      ],
    });
    const { result } = renderHook(() => useEntityLaunches("pad_id", 5));
    expect(result.current.all.map((l) => l.id)).toEqual([4, 1, 2, 5]);
    expect(result.current.upcoming.map((l) => l.id)).toEqual([4, 1]);
    expect(result.current.past.map((l) => l.id)).toEqual([2]);
  });
});
