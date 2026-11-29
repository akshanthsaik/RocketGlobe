import type { StateCreator } from "zustand";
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
> = (set, get) => ({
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
    if (!timelineDate && timelineRange) set({ timelineDate: timelineRange[0] });
    set({ isTimelinePlaying: true });

    const step = () => {
      const state = get();
      if (!state.isTimelinePlaying) return;

      const current = state.timelineDate;
      const launches = getTimelineLaunches(state.launches);
      if (launches.length === 0 || !current) {
        set({ isTimelinePlaying: false });
        return;
      }

      const next = launches.find(
        (launch) => launch.net && new Date(launch.net) > current,
      );
      if (!next?.net) {
        set({ isTimelinePlaying: false });
        return;
      }

      set({
        timelineDate: new Date(next.net),
        selection: { ...state.selection, launch: next },
      });
      playbackTimer = setTimeout(step, STEP_MS_AT_1X / state.timelineSpeed);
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
    const { timelineDate, launches, selection } = get();
    if (!timelineDate) return;

    const next = getTimelineLaunches(launches).find(
      (launch) => launch.net && new Date(launch.net) > timelineDate,
    );
    if (next?.net) {
      set({
        timelineDate: new Date(next.net),
        selection: { ...selection, launch: next },
      });
    }
  },

  prevLaunch: () => {
    const { timelineDate, launches, selection } = get();
    if (!timelineDate) return;

    const earlier = getTimelineLaunches(launches).filter(
      (launch) => launch.net && new Date(launch.net) < timelineDate,
    );
    const previous = earlier[earlier.length - 1];
    if (previous?.net) {
      set({
        timelineDate: new Date(previous.net),
        selection: { ...selection, launch: previous },
      });
    }
  },
});
