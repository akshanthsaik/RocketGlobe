import { describe, expect, it } from "vitest";
import {
  applyDownloadEvent,
  formatDownloadProgress,
  NO_PROGRESS,
  progressFraction,
} from "./progress";

const MB = 1024 * 1024;

describe("applyDownloadEvent", () => {
  it("takes the total from Started and accumulates chunks", () => {
    let progress = applyDownloadEvent(NO_PROGRESS, {
      event: "Started",
      data: { contentLength: 10 * MB },
    });
    progress = applyDownloadEvent(progress, {
      event: "Progress",
      data: { chunkLength: 2 * MB },
    });
    progress = applyDownloadEvent(progress, {
      event: "Progress",
      data: { chunkLength: 3 * MB },
    });
    expect(progress).toEqual({ downloaded: 5 * MB, total: 10 * MB });
    expect(applyDownloadEvent(progress, { event: "Finished" })).toBe(progress);
  });

  it("treats a missing or zero content length as unknown", () => {
    expect(
      applyDownloadEvent(NO_PROGRESS, { event: "Started", data: {} }).total,
    ).toBeNull();
    expect(
      applyDownloadEvent(NO_PROGRESS, {
        event: "Started",
        data: { contentLength: 0 },
      }).total,
    ).toBeNull();
  });
});

describe("progressFraction", () => {
  it("is null when the size is unknown", () => {
    expect(progressFraction({ downloaded: MB, total: null })).toBeNull();
  });

  it("is the downloaded share, capped at 1", () => {
    expect(progressFraction({ downloaded: MB, total: 4 * MB })).toBe(0.25);
    expect(progressFraction({ downloaded: 5 * MB, total: 4 * MB })).toBe(1);
  });
});

describe("formatDownloadProgress", () => {
  it("shows both sizes when the total is known", () => {
    expect(
      formatDownloadProgress({ downloaded: 12.34 * MB, total: 85 * MB }),
    ).toBe("12.3 of 85.0 MB");
  });

  it("never shows more downloaded than the total", () => {
    expect(
      formatDownloadProgress({ downloaded: 90 * MB, total: 85 * MB }),
    ).toBe("85.0 of 85.0 MB");
  });

  it("shows only the downloaded amount when the total is unknown", () => {
    expect(formatDownloadProgress({ downloaded: 3 * MB, total: null })).toBe(
      "3.0 MB downloaded",
    );
  });
});
