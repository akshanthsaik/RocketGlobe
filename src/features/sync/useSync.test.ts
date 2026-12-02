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

/** A real Response, so a second read of its body fails as it would in the app. */
const reply = (status: number, body: unknown = {}) =>
  new Response(typeof body === "string" ? body : JSON.stringify(body), {
    status,
  });

const running = () =>
  reply(200, makeSyncStatus({ is_sync_running: true, run: makeSyncRun() }));
const succeeded = () =>
  reply(
    200,
    makeSyncStatus({
      run: makeSyncRun({
        is_active: false,
        status: "success",
        stats: { launches: 12 },
      }),
    }),
  );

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
      .mockResolvedValueOnce(running())
      .mockResolvedValueOnce(succeeded());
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

  it("starts the cooldown without a banner when a quiet sync is refused", async () => {
    vi.mocked(startSync).mockResolvedValue(
      reply(429, { retry_after_seconds: 120 }),
    );
    const { result } = renderHook(() => useSync());

    await act(() => result.current.sync({ quiet: true }));
    expect(result.current.isCoolingDown).toBe(true);
    expect(result.current.feedback).toBeNull();
  });

  it("shows no banner at all for a quiet sync that fails to start", async () => {
    vi.mocked(startSync).mockRejectedValue(new Error("offline"));
    const { result } = renderHook(() => useSync());

    await act(() => result.current.sync({ quiet: true }));
    expect(result.current.isSyncing).toBe(false);
    expect(result.current.feedback).toBeNull();
  });

  it("waits for a slow status response before polling again", async () => {
    vi.mocked(startSync).mockResolvedValue(reply(202, { run_id: "run-7" }));
    let answer: (response: Response) => void = () => {};
    vi.mocked(getSyncStatus)
      .mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
      .mockResolvedValueOnce(succeeded());
    const { result } = renderHook(() => useSync());

    await act(() => result.current.sync());
    await poll();
    await poll();
    await poll();
    expect(getSyncStatus).toHaveBeenCalledOnce();

    await act(async () => answer(running()));
    await poll();
    expect(getSyncStatus).toHaveBeenCalledTimes(2);
    expect(result.current.isSyncing).toBe(false);
  });

  it("rides out a failed poll and still finishes the run", async () => {
    vi.mocked(startSync).mockResolvedValue(reply(202, { run_id: "run-7" }));
    vi.mocked(getSyncStatus)
      .mockResolvedValueOnce(reply(500))
      .mockResolvedValueOnce(succeeded());
    const { result } = renderHook(() => useSync());

    await act(() => result.current.sync());
    await poll();
    expect(result.current.isSyncing).toBe(true);

    await poll();
    expect(fetchAllData).toHaveBeenCalledOnce();
    expect(result.current.feedback).toEqual({
      type: "success",
      message: "Synced 12 launches.",
    });
  });

  it("gives up after three consecutive failed status checks", async () => {
    vi.mocked(startSync).mockResolvedValue(reply(409, { run_id: "run-3" }));
    vi.mocked(getSyncStatus).mockImplementation(async () => reply(500));
    const { result } = renderHook(() => useSync());

    await act(() => result.current.sync());
    expect(result.current.feedback?.message).toMatch(/^Sync already running/);

    await poll();
    await poll();
    expect(result.current.isSyncing).toBe(true);

    await poll();
    await poll();
    expect(getSyncStatus).toHaveBeenCalledTimes(3);
    expect(result.current.isSyncing).toBe(false);
    expect(result.current.feedback).toEqual({
      type: "error",
      message: "Failed to poll sync status.",
    });
  });

  it("reports a failed start with the raw body when it is not JSON", async () => {
    vi.mocked(startSync).mockResolvedValue(reply(500, "Internal Server Error"));
    const { result } = renderHook(() => useSync());

    await act(() => result.current.sync());
    expect(result.current.feedback).toEqual({
      type: "error",
      message: "Failed to start sync: Internal Server Error",
    });
  });

  it("reads when data was last synced once data has loaded, and after a sync", async () => {
    vi.mocked(getSyncStatus).mockResolvedValueOnce(
      reply(
        200,
        makeSyncStatus({ last_synced_at: "2026-11-30T09:30:00+00:00" }),
      ),
    );
    const { result } = renderHook(() => useSync());
    expect(result.current.lastSyncedAt).toBeUndefined();

    await act(async () => seedStore({ lastRefresh: new Date() }));
    expect(result.current.lastSyncedAt).toBe("2026-11-30T09:30:00+00:00");

    vi.mocked(startSync).mockResolvedValue(reply(202, { run_id: "run-8" }));
    vi.mocked(getSyncStatus).mockResolvedValueOnce(
      reply(
        200,
        makeSyncStatus({
          run: makeSyncRun({ is_active: false, status: "success" }),
          last_synced_at: "2026-12-01T08:00:00+00:00",
        }),
      ),
    );
    await act(() => result.current.sync());
    await poll();
    expect(result.current.lastSyncedAt).toBe("2026-12-01T08:00:00+00:00");
  });
});
