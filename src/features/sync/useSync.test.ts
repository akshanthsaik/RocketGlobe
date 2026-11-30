import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getSyncStatus, startSync } from "../../api/sync";
import { makeSyncRun, makeSyncStatus } from "../../test/factories";
import { resetStore, seedStore } from "../../test/store";
import { useSync } from "./useSync";

vi.mock("../../api/sync", () => ({
  startSync: vi.fn(),
  getSyncStatus: vi.fn(),
}));

/** Just enough of a fetch Response for useSync to read. */
const reply = (status: number, body: unknown = {}) =>
  ({
    status,
    ok: status >= 200 && status < 300,
    json: async () => body,
    text: async () => "",
  }) as Response;

const fetchAllData = vi.fn(async () => {});

/** Lets a poll interval fire and its awaited work settle. */
const poll = () => act(() => vi.advanceTimersByTimeAsync(3000));

beforeEach(() => {
  vi.useFakeTimers();
  resetStore();
  seedStore({ fetchAllData });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("useSync", () => {
  it("polls an accepted run until it succeeds, then reloads data", async () => {
    vi.mocked(startSync).mockResolvedValue(reply(202, { run_id: "run-7" }));
    vi.mocked(getSyncStatus)
      .mockResolvedValueOnce(
        reply(
          200,
          makeSyncStatus({ is_sync_running: true, run: makeSyncRun() }),
        ),
      )
      .mockResolvedValueOnce(
        reply(
          200,
          makeSyncStatus({
            run: makeSyncRun({
              is_active: false,
              status: "success",
              stats: { launches: 12 },
            }),
          }),
        ),
      );
    const { result } = renderHook(() => useSync());

    await act(() => result.current.sync());
    expect(result.current.isSyncing).toBe(true);
    expect(result.current.feedback?.message).toMatch(/^Sync started/);

    await poll();
    expect(result.current.run?.status).toBe("running");
    expect(fetchAllData).not.toHaveBeenCalled();

    await poll();
    expect(getSyncStatus).toHaveBeenCalledWith("run-7");
    expect(fetchAllData).toHaveBeenCalledOnce();
    expect(result.current.isSyncing).toBe(false);
    expect(result.current.feedback).toEqual({
      type: "success",
      message: "Synced 12 launches.",
    });

    await poll();
    expect(getSyncStatus).toHaveBeenCalledTimes(2);
  });

  it("starts a cooldown on a 429 and refuses to sync until it runs out", async () => {
    vi.mocked(startSync).mockResolvedValue(
      reply(429, { retry_after_seconds: 120 }),
    );
    const { result } = renderHook(() => useSync());

    await act(() => result.current.sync());
    expect(result.current).toMatchObject({
      isCoolingDown: true,
      cooldownSeconds: 120,
      feedback: {
        type: "info",
        message: "LL2 rate limit active. Try sync again in about 2 min.",
      },
    });

    await act(() => result.current.sync());
    expect(startSync).toHaveBeenCalledOnce();

    await act(() => vi.advanceTimersByTimeAsync(120_000));
    expect(result.current.isCoolingDown).toBe(false);
    await act(() => result.current.sync());
    expect(startSync).toHaveBeenCalledTimes(2);
  });

  it("stops polling and reports a failed status check", async () => {
    vi.mocked(startSync).mockResolvedValue(reply(409, { run_id: "run-3" }));
    vi.mocked(getSyncStatus).mockResolvedValue(reply(500));
    const { result } = renderHook(() => useSync());

    await act(() => result.current.sync());
    expect(result.current.feedback?.message).toMatch(/^Sync already running/);

    await poll();
    await poll();
    expect(getSyncStatus).toHaveBeenCalledOnce();
    expect(result.current.isSyncing).toBe(false);
    expect(result.current.feedback).toEqual({
      type: "error",
      message: "Failed to poll sync status.",
    });
  });
});
