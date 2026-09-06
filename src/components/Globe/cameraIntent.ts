// src/components/Globe/cameraIntent.ts
import type { Agency, Launch, Pad, Rocket } from "../../lib/api";
import type { GlobeMode } from "../../store/launchStore";

/**
 * Where the camera should be pointed.
 *
 * The single answer to "where should the camera be", derived from the four
 * things that can ask for it. Pure and Cesium-free, so it is unit tested
 * without a viewer; `Globe.tsx` is left with one effect that flies there.
 */

/** A pad the camera can be sent to, plus the labels the focus card shows. */
export interface PadTarget {
  padId: number;
  padName: string;
  /**
   * Only known when the focus came from a launch: LL2 gives a pad no operator
   * of its own, so pad, rocket and timeline focus leave this null and the focus
   * card shows the pad name alone.
   */
  agencyName: string | null;
}

/**
 * `overview` means nothing is selected. It carries the mode it was derived
 * under so the two are distinguishable, but it never flies: only the Reset view
 * control returns the camera to the overview.
 */
export type CameraIntent =
  | { kind: "overview"; mode: GlobeMode }
  | ({ kind: "pad" } & PadTarget);

/** The four things that can independently ask for the camera. */
export type FocusSource = "launch" | "pad" | "rocket" | "timeline";

export const FOCUS_SOURCES: readonly FocusSource[] = [
  "launch",
  "pad",
  "rocket",
  "timeline",
];

/** Order used until something is selected; recency reorders it thereafter. */
export const DEFAULT_FOCUS_PRIORITY: readonly FocusSource[] = FOCUS_SOURCES;

/** What each source resolves to right now; null where that source is idle. */
export type CameraCandidates = Record<FocusSource, PadTarget | null>;

export interface CameraCandidateInput {
  globeMode: GlobeMode;
  selectedLaunch: Launch | null;
  selectedPad: Pad | null;
  selectedRocket: Rocket | null;
  timelineEnabled: boolean;
  /** Already filtered to the current timeline date, oldest first. */
  timelineLaunches: Launch[];
  launches: Launch[];
  padById: Map<number, Pad>;
  agencyById: Map<number, Agency>;
}

function targetForLaunch(
  launch: Launch | null | undefined,
  padById: Map<number, Pad>,
  agencyById: Map<number, Agency>,
): PadTarget | null {
  if (!launch?.pad_id) return null;
  const pad = padById.get(launch.pad_id);
  if (!pad) return null;

  const agency = launch.agency_id
    ? agencyById.get(launch.agency_id)
    : undefined;
  return {
    padId: pad.id,
    padName: pad.name,
    agencyName: agency?.name ?? null,
  };
}

/**
 * The pad a rocket has flown from most.
 *
 * Not the centroid of every pad it has used: for a rocket flown from separated
 * sites (Baikonur and Kourou, say) that lands on an empty-ocean midpoint that
 * is not any real place. Ties resolve to the first pad in `launches` order —
 * arbitrary, but stable for a given dataset.
 */
export function mostUsedPadIdForRocket(
  launches: Launch[],
  rocketId: number,
): number | null {
  const countsByPadId = new Map<number, number>();
  for (const launch of launches) {
    if (launch.rocket_id !== rocketId || !launch.pad_id) continue;
    countsByPadId.set(
      launch.pad_id,
      (countsByPadId.get(launch.pad_id) ?? 0) + 1,
    );
  }

  let topPadId: number | null = null;
  let topCount = -1;
  for (const [padId, count] of countsByPadId) {
    if (count > topCount) {
      topPadId = padId;
      topCount = count;
    }
  }
  return topPadId;
}

export function resolveCameraCandidates(
  input: CameraCandidateInput,
): CameraCandidates {
  const { padById, agencyById } = input;

  const launch = targetForLaunch(input.selectedLaunch, padById, agencyById);

  const pad = input.selectedPad
    ? {
        padId: input.selectedPad.id,
        padName: input.selectedPad.name,
        agencyName: null,
      }
    : null;

  // Rocket and timeline are gated on their own mode: a rocket selected from a
  // launch's detail view, which does not change mode, must not yank the camera
  // away from that launch.
  let rocket: PadTarget | null = null;
  if (input.globeMode === "rockets" && input.selectedRocket) {
    const padId = mostUsedPadIdForRocket(
      input.launches,
      input.selectedRocket.id,
    );
    const resolved = padId === null ? undefined : padById.get(padId);
    if (resolved) {
      rocket = {
        padId: resolved.id,
        padName: resolved.name,
        agencyName: null,
      };
    }
  }

  let timeline: PadTarget | null = null;
  if (
    input.globeMode === "launches" &&
    input.timelineEnabled &&
    input.timelineLaunches.length > 0
  ) {
    const current = input.timelineLaunches[input.timelineLaunches.length - 1];
    const resolved = targetForLaunch(current, padById, agencyById);
    // Scrubbing moves the camera without touching `selectedLaunch`, so the
    // timeline needs a candidate of its own.
    if (resolved) timeline = { ...resolved, agencyName: null };
  }

  return { launch, pad, rocket, timeline };
}

export function padTargetsEqual(
  a: PadTarget | null,
  b: PadTarget | null,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.padId === b.padId &&
    a.padName === b.padName &&
    a.agencyName === b.agencyName
  );
}

export function cameraIntentsEqual(
  a: CameraIntent | null,
  b: CameraIntent | null,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  if (a.kind === "overview" && b.kind === "overview") return a.mode === b.mode;
  if (a.kind === "pad" && b.kind === "pad") return padTargetsEqual(a, b);
  return false;
}

/**
 * Move whichever sources just changed to the front of the priority list.
 *
 * Recency, not a fixed order: selections are not cleared when a different one
 * is made (`navigateToPad` leaves an earlier `selectedLaunch` standing), so a
 * fixed "launch always wins" rule would make clicking a pad do nothing once any
 * launch had been selected.
 */
export function nextFocusPriority(
  previous: CameraCandidates | null,
  current: CameraCandidates,
  priority: readonly FocusSource[],
): FocusSource[] {
  if (!previous) return [...priority];

  const changed = FOCUS_SOURCES.filter(
    (source) =>
      current[source] !== null &&
      !padTargetsEqual(previous[source], current[source]),
  );
  if (changed.length === 0) return [...priority];

  return [
    ...changed,
    ...priority.filter((source) => !changed.includes(source)),
  ];
}

/** First source in priority order that has something to point at. */
export function pickCameraIntent(
  candidates: CameraCandidates,
  priority: readonly FocusSource[],
  mode: GlobeMode,
): CameraIntent {
  for (const source of priority) {
    const target = candidates[source];
    if (target) return { kind: "pad", ...target };
  }
  return { kind: "overview", mode };
}
