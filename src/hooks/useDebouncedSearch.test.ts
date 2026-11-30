import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useDebouncedSearch } from "./useDebouncedSearch";

describe("useDebouncedSearch", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  it("echoes typing at once but commits only the last value once typing pauses", () => {
    const commit = vi.fn();
    const { result } = renderHook(() => useDebouncedSearch("", commit));

    act(() => result.current.onChange("fal"));
    act(() => vi.advanceTimersByTime(150));
    act(() => result.current.onChange("falcon"));
    expect(result.current.input).toBe("falcon");

    act(() => vi.advanceTimersByTime(199));
    expect(commit).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(commit).toHaveBeenCalledExactlyOnceWith("falcon");
  });

  it("reset empties the box and drops the pending commit", () => {
    const commit = vi.fn();
    const { result } = renderHook(() => useDebouncedSearch("pad", commit));
    expect(result.current.input).toBe("pad");

    act(() => result.current.onChange("pad 3"));
    act(() => result.current.reset());
    act(() => vi.advanceTimersByTime(1000));

    expect(result.current.input).toBe("");
    expect(commit).not.toHaveBeenCalled();
  });

  it("drops the pending commit on unmount", () => {
    const commit = vi.fn();
    const { result, unmount } = renderHook(() =>
      useDebouncedSearch("", commit),
    );

    act(() => result.current.onChange("x"));
    unmount();
    vi.advanceTimersByTime(1000);
    expect(commit).not.toHaveBeenCalled();
  });
});
