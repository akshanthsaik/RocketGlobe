import type { StateCreator } from "zustand";
import type { Launch } from "../api/types";
import { getTimelineLaunches } from "../domain/launches/history";
import type { AppState } from "./index";

const STEP_MS_AT_1X = 4000;
const START_DELAY_MS = 500;

let playbackTimer: ReturnType<typeof setTimeout> | null = null;

function stopPlaybackTimer() {
  if (playbackTimer !== null) {
    clearTimeout(playbackTimer);
    playbackTimer = null;
  }
}

export interface TimelineSlice {
  timelineEnabled: boolean;
  timelineDate: Date | null;
  isTimelinePlaying: boolean;
  timelineSpeed: 1 | 2;
  /** Earliest launch to now; set by fetchAllData. */
  timelineRange: [Date, Date] | null;

  /** Enabling forces the Previous stage, the only one the timeline can reach. */
  setTimelineEnabled: (enabled: boolean) => void;
  setTimelineDate: (date: Date | null) => void;
  playTimeline: () => void;
  pauseTimeline: () => void;
  resetTimeline: () => void;
  setTimelineSpeed: (speed: 1 | 2) => void;
  nextLaunch: () => void;
  prevLaunch: () => void;
}

export const createTimelineSlice: StateCreator<
  AppState,
  [],
  [],
  TimelineSlice
> = (set, get) => {
  /** Moves the playhead onto `launch` and selects it; false when there is none. */
  const stepTo = (launch: Launch | undefined) => {
    if (!launch?.net) return false;
    set({
      timelineDate: new Date(launch.net),
      selection: { ...get().selection, launch },
    });
    return true;
  };

  const launchAfter = (date: Date) =>
    getTimelineLaunches(get().launches).find(
      (launch) => launch.net && new Date(launch.net) > date,
    );

  return {
    timelineEnabled: false,
    timelineDate: null,
    isTimelinePlaying: false,
    timelineSpeed: 1,
    timelineRange: null,

    setTimelineEnabled: (enabled) =>
      set({
        timelineEnabled: enabled,
        ...(enabled ? { launchStage: "previous" as const } : {}),
      }),

    setTimelineDate: (date) => set({ timelineDate: date }),

    playTimeline: () => {
      const { timelineDate, timelineRange } = get();
      if (!timelineDate && timelineRange) {
        set({ timelineDate: timelineRange[0] });
      }
      set({ isTimelinePlaying: true });

      const step = () => {
        const { isTimelinePlaying, timelineDate, timelineSpeed } = get();
        if (!isTimelinePlaying) return;
        if (!timelineDate || !stepTo(launchAfter(timelineDate))) {
          set({ isTimelinePlaying: false });
          return;
        }
        playbackTimer = setTimeout(step, STEP_MS_AT_1X / timelineSpeed);
      };

      playbackTimer = setTimeout(step, START_DELAY_MS);
    },

    pauseTimeline: () => {
      stopPlaybackTimer();
      set({ isTimelinePlaying: false });
    },

    resetTimeline: () => {
      stopPlaybackTimer();
      const range = get().timelineRange;
      set({ timelineDate: range ? range[0] : null, isTimelinePlaying: false });
    },

    setTimelineSpeed: (speed) => set({ timelineSpeed: speed }),

    nextLaunch: () => {
      const { timelineDate } = get();
      if (timelineDate) stepTo(launchAfter(timelineDate));
    },

    prevLaunch: () => {
      const { timelineDate, launches } = get();
      if (!timelineDate) return;
      const earlier = getTimelineLaunches(launches).filter(
        (launch) => launch.net && new Date(launch.net) < timelineDate,
      );
      stepTo(earlier.at(-1));
    },
  };
};
