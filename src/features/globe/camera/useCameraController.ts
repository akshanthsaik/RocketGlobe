import { useCallback, useEffect, useRef, useState } from "react";
import * as Cesium from "cesium";
import { useAppStore } from "../../../store";
import type { GlobeLayers } from "../viewer/useGlobeViewer";
import {
  DEFAULT_FOCUS_PRIORITY,
  cameraIntentsEqual,
  nextFocusPriority,
  pickCameraIntent,
  resolveCameraCandidates,
  type CameraCandidateInput,
  type CameraCandidates,
  type CameraIntent,
  type FocusSource,
  type PadTarget,
} from "./cameraIntent";
import { FOCUS_ALTITUDE_METRES, flyToOverview, flyToPadFocus } from "./flights";

interface FocusCard {
  padName: string;
  agencyName: string | null;
}

/**
 * The globe's only camera driver. Every focus source resolves to one intent
 * (see cameraIntent.ts), and an unchanged intent issues no flight, so two
 * sources pointing at the same pad never race each other.
 *
 * `input` must be memoized: a new object is what triggers re-resolution.
 */
export function useCameraController(
  layers: GlobeLayers | null,
  input: CameraCandidateInput,
) {
  /** Shown while a pad flight is in the air. */
  const [focusCard, setFocusCard] = useState<FocusCard | null>(null);
  /**
   * The pad last flown to. Kept locally rather than written to the store's
   * selection, which is itself a camera input.
   */
  const [flownPadId, setFlownPadId] = useState<number | null>(null);

  const lastIntent = useRef<CameraIntent | null>(null);
  const lastCandidates = useRef<CameraCandidates | null>(null);
  const focusPriority = useRef<FocusSource[]>([...DEFAULT_FOCUS_PRIORITY]);
  const isFlying = useRef(false);
  const pendingTarget = useRef<PadTarget | null>(null);
  const flightGeneration = useRef(0);

  const viewer = layers?.viewer ?? null;
  const { padById } = input;

  /**
   * One flight at a time, newest destination wins. Starting a flyTo mid-tween
   * cancels the running one, and doing that repeatedly (dragging the
   * scrubber) leaves the camera degenerate.
   */
  const flyToPadTarget = useCallback(
    (target: PadTarget) => {
      if (!viewer) return;
      if (isFlying.current) {
        pendingTarget.current = target;
        return;
      }

      // A cancelled earlier flight can still fire its callback; only this
      // flight's own completion may settle it.
      const generation = (flightGeneration.current += 1);
      const settle = () => {
        if (flightGeneration.current !== generation) return;
        isFlying.current = false;
        setFocusCard(null);

        const pending = pendingTarget.current;
        if (pending) {
          pendingTarget.current = null;
          flyToPadTarget(pending);
        }
      };

      const pad = padById.get(target.padId);
      if (!pad) return;

      setFocusCard({ padName: target.padName, agencyName: target.agencyName });
      setFlownPadId(pad.id);
      isFlying.current = true;

      flyToPadFocus(
        viewer,
        Cesium.Cartesian3.fromDegrees(
          pad.longitude,
          pad.latitude,
          FOCUS_ALTITUDE_METRES,
        ),
        { onComplete: settle, onCancel: settle },
      );
    },
    [viewer, padById],
  );

  useEffect(() => {
    if (!viewer) return;

    const candidates = resolveCameraCandidates(input);
    focusPriority.current = nextFocusPriority(
      lastCandidates.current,
      candidates,
      focusPriority.current,
    );
    lastCandidates.current = candidates;

    const intent = pickCameraIntent(
      candidates,
      focusPriority.current,
      input.globeMode,
    );
    if (cameraIntentsEqual(intent, lastIntent.current)) return;
    lastIntent.current = intent;

    // An overview intent never flies: changing tab or backing out of the
    // sidebar leaves the camera where it is. Only Reset view flies out.
    if (intent.kind === "overview") {
      setFocusCard(null);
      setFlownPadId(null);
      return;
    }

    flyToPadTarget(intent);
  }, [viewer, input, flyToPadTarget]);

  /** Back to the top: clears the sidebar selection as well as flying out. */
  const resetView = useCallback(() => {
    useAppStore.getState().resetSidebarView();
    setFlownPadId(null);
    if (viewer) flyToOverview(viewer);
  }, [viewer]);

  return { focusCard, flownPadId, resetView };
}
