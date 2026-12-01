import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useNow } from "./useNow";

const START = Date.parse("2026-12-01T12:00:00Z");

describe("useNow", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(START);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns the current time and ticks every interval", () => {
    const { result } = renderHook(() => useNow(1000));
    expect(result.current).toBe(START);

    act(() => vi.advanceTimersByTime(999));
    expect(result.current).toBe(START);
    act(() => vi.advanceTimersByTime(1));
    expect(result.current).toBe(START + 1000);
    act(() => vi.advanceTimersByTime(2000));
    expect(result.current).toBe(START + 3000);
  });

  it("restarts its timer when the interval changes", () => {
    const { result, rerender } = renderHook(({ ms }) => useNow(ms), {
      initialProps: { ms: 1000 },
    });

    rerender({ ms: 60_000 });
    act(() => vi.advanceTimersByTime(59_999));
    expect(result.current).toBe(START);
    act(() => vi.advanceTimersByTime(1));
    expect(result.current).toBe(START + 60_000);
  });

  it("clears its timer on unmount", () => {
    const { unmount } = renderHook(() => useNow(1000));
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
