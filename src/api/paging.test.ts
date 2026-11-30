import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchAllPages } from "./paging";

/** Fails `failures` times with `message`, then serves one short page. */
function flaky(failures: number, message: string) {
  let calls = 0;
  return vi.fn(async () => {
    calls += 1;
    if (calls <= failures) throw new Error(message);
    return [1, 2];
  });
}

/** Runs to completion under fake timers, resolving to the rows or the error. */
async function settle(fetchPage: () => Promise<number[]>) {
  const settled = fetchAllPages(fetchPage, 10).catch((error: Error) => error);
  await vi.runAllTimersAsync();
  return settled;
}

describe("fetchAllPages", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  it("pages until a short page, reporting rows so far after each non-empty page", async () => {
    const rows = Array.from({ length: 20 }, (_, i) => i);
    const fetchPage = vi.fn(async (skip: number, limit: number) =>
      rows.slice(skip, skip + limit),
    );
    const seen: number[] = [];

    expect(
      await fetchAllPages(fetchPage, 10, (soFar) => seen.push(soFar.length)),
    ).toEqual(rows);
    // An exactly full last page needs one more request to prove it was last.
    expect(fetchPage.mock.calls).toEqual([
      [0, 10],
      [10, 10],
      [20, 10],
    ]);
    expect(seen).toEqual([10, 20]);
  });

  it.each([
    "Failed to fetch",
    "API Error 502: Bad Gateway",
    "API Error 503: Service Unavailable",
  ])("retries a transport failure: %s", async (message) => {
    const fetchPage = flaky(3, message);
    expect(await settle(fetchPage)).toEqual([1, 2]);
    expect(fetchPage).toHaveBeenCalledTimes(4);
  });

  it("gives up after eight attempts with the last error", async () => {
    const fetchPage = flaky(Infinity, "Failed to fetch");
    expect(await settle(fetchPage)).toEqual(new Error("Failed to fetch"));
    expect(fetchPage).toHaveBeenCalledTimes(8);
  });

  it.each(["API Error 404: Not Found", "API Error 500: Internal Server Error"])(
    "does not retry an answer from the server: %s",
    async (message) => {
      const fetchPage = flaky(1, message);
      expect(await settle(fetchPage)).toEqual(new Error(message));
      expect(fetchPage).toHaveBeenCalledTimes(1);
    },
  );
});
