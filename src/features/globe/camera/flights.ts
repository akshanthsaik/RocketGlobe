import * as Cesium from "cesium";
import {
  DEFAULT_CAMERA_DESTINATION,
  NADIR_ORIENTATION,
  ensureCameraUsable,
  recoverCamera,
} from "./cameraSafety";

/** Altitude the camera settles at over a focused pad. */
const FOCUS_ALTITUDE_METRES = 650_000;

/**
 * Cesium's arc controls. Above `pitchAdjustHeight` the camera looks ahead
 * rather than down, so climb and descent read as one flight; `maximumHeight`
 * keeps a short pad-to-pad hop from climbing like a cross-globe one.
 */
const FLYOVER_PITCH_ADJUST_HEIGHT = FOCUS_ALTITUDE_METRES;
const FLYOVER_MAXIMUM_HEIGHT = 2_500_000;

function flyTo(
  viewer: Cesium.Viewer,
  destination: Cesium.Cartesian3,
  options: { duration: number; maximumHeight?: number; settle?: () => void },
) {
  ensureCameraUsable(viewer);

  try {
    viewer.camera.flyTo({
      destination,
      orientation: NADIR_ORIENTATION,
      duration: options.duration,
      pitchAdjustHeight: FLYOVER_PITCH_ADJUST_HEIGHT,
      maximumHeight: options.maximumHeight,
      complete: options.settle,
      cancel: options.settle,
    });
  } catch (error) {
    console.error("camera.flyTo threw synchronously, recovering camera", error);
    recoverCamera(viewer);
    options.settle?.();
  }
}

/** The one way the globe flies to a pad. `settle` runs however it ends. */
export function flyToPadFocus(
  viewer: Cesium.Viewer,
  longitude: number,
  latitude: number,
  settle: () => void,
) {
  const destination = Cesium.Cartesian3.fromDegrees(
    longitude,
    latitude,
    FOCUS_ALTITUDE_METRES,
  );
  // A non-finite destination crashes Cesium inside its tween; refuse it.
  const { x, y, z } = destination;
  if (![x, y, z].every(Number.isFinite)) {
    console.warn("flyToPadFocus: non-finite destination, skipping flight");
    settle();
    return;
  }

  flyTo(viewer, destination, {
    duration: 2,
    maximumHeight: FLYOVER_MAXIMUM_HEIGHT,
    settle,
  });
}

/** Back to the whole-Earth view. */
export function flyToOverview(viewer: Cesium.Viewer) {
  flyTo(viewer, DEFAULT_CAMERA_DESTINATION, { duration: 1.5 });
}
