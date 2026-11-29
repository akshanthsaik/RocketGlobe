import * as Cesium from "cesium";
import {
  DEFAULT_CAMERA_DESTINATION,
  NADIR_ORIENTATION,
  ensureCameraUsable,
  recoverCamera,
} from "./cameraSafety";

/** Altitude the camera settles at over a focused pad. */
export const FOCUS_ALTITUDE_METRES = 650_000;

/**
 * Cesium's arc controls. Above `pitchAdjustHeight` the camera looks ahead
 * rather than down, so climb and descent read as one flight; `maximumHeight`
 * keeps a short pad-to-pad hop from climbing like a cross-globe one.
 */
const FLYOVER_PITCH_ADJUST_HEIGHT = FOCUS_ALTITUDE_METRES;
const FLYOVER_MAXIMUM_HEIGHT = 2_500_000;

interface FlightCallbacks {
  onComplete?: () => void;
  onCancel?: () => void;
}

/** The one way the globe flies to a pad. */
export function flyToPadFocus(
  viewer: Cesium.Viewer,
  destination: Cesium.Cartesian3,
  callbacks: FlightCallbacks,
) {
  // A non-finite destination crashes Cesium inside its tween; refuse it.
  const { x, y, z } = destination;
  if (![x, y, z].every(Number.isFinite)) {
    console.warn(
      "flyToPadFocus: destination has non-finite component, skipping flight",
      destination,
    );
    callbacks.onCancel?.();
    return;
  }

  ensureCameraUsable(viewer);

  try {
    viewer.camera.flyTo({
      destination,
      orientation: NADIR_ORIENTATION,
      duration: 2,
      pitchAdjustHeight: FLYOVER_PITCH_ADJUST_HEIGHT,
      maximumHeight: FLYOVER_MAXIMUM_HEIGHT,
      complete: callbacks.onComplete,
      cancel: callbacks.onCancel,
    });
  } catch (error) {
    console.error(
      "flyToPadFocus: camera.flyTo threw synchronously, recovering camera",
      error,
    );
    recoverCamera(viewer);
    callbacks.onCancel?.();
  }
}

/** Back to the whole-Earth view. */
export function flyToOverview(viewer: Cesium.Viewer) {
  ensureCameraUsable(viewer);

  try {
    viewer.camera.flyTo({
      destination: DEFAULT_CAMERA_DESTINATION,
      orientation: NADIR_ORIENTATION,
      duration: 1.5,
      pitchAdjustHeight: FLYOVER_PITCH_ADJUST_HEIGHT,
    });
  } catch (error) {
    console.error(
      "flyToOverview: camera.flyTo threw synchronously, recovering camera",
      error,
    );
    recoverCamera(viewer);
  }
}
