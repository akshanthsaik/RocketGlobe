import * as Cesium from "cesium";

/** Where the globe starts, and where Reset view flies back to. */
export const DEFAULT_CAMERA_DESTINATION = Cesium.Cartesian3.fromDegrees(
  0,
  30,
  20_000_000,
);

/**
 * Straight down, but never exactly. A pitch of exactly -PI/2 is a gimbal
 * singularity that crashes Cesium's tween math at extreme latitudes, so every
 * camera move passes this orientation explicitly. The 0.006 degree tilt is
 * invisible at any reachable altitude.
 */
export const NADIR_ORIENTATION = {
  heading: 0.0,
  pitch: -(Math.PI / 2 - 1e-4),
  roll: 0.0,
};

/**
 * Repair a camera whose direction/up/right fields have gone degenerate.
 *
 * No Cesium method can do this: every camera accessor (positionWC, pick,
 * flyTo, even setView) first normalises those same fields and throws
 * "normalized result is not a number". So the frame is computed independently
 * and written straight into the raw fields. Exact nadir is safe here; the
 * singularity is in deriving a rotation to it, not in holding it.
 */
export function recoverCamera(viewer: Cesium.Viewer) {
  const camera = viewer.camera;
  camera.cancelFlight();

  const enuFrame = Cesium.Transforms.eastNorthUpToFixedFrame(
    DEFAULT_CAMERA_DESTINATION,
    viewer.scene.globe.ellipsoid,
  );
  const east = Cesium.Matrix4.getColumn(enuFrame, 0, new Cesium.Cartesian4());
  const north = Cesium.Matrix4.getColumn(enuFrame, 1, new Cesium.Cartesian4());
  const localUp = Cesium.Matrix4.getColumn(
    enuFrame,
    2,
    new Cesium.Cartesian4(),
  );

  Cesium.Cartesian3.clone(DEFAULT_CAMERA_DESTINATION, camera.position);
  Cesium.Cartesian3.negate(
    new Cesium.Cartesian3(localUp.x, localUp.y, localUp.z),
    camera.direction,
  );
  Cesium.Cartesian3.clone(
    new Cesium.Cartesian3(north.x, north.y, north.z),
    camera.up,
  );
  Cesium.Cartesian3.clone(
    new Cesium.Cartesian3(east.x, east.y, east.z),
    camera.right,
  );

  // Writing fields directly triggers no repaint in requestRenderMode.
  viewer.scene.requestRender();
}

/**
 * Whether Cesium can still do arithmetic on the camera. Reads only the plain
 * fields: the WC getters throw on exactly the state this detects.
 */
export function cameraIsUsable(viewer: Cesium.Viewer): boolean {
  const camera = viewer.camera;
  const vectors = [camera.position, camera.direction, camera.up, camera.right];

  return vectors.every(
    (vector) =>
      vector &&
      Number.isFinite(vector.x) &&
      Number.isFinite(vector.y) &&
      Number.isFinite(vector.z) &&
      Cesium.Cartesian3.magnitudeSquared(vector) > 0,
  );
}

/** Repair before flying: flyTo reads the current camera and would throw first. */
export function ensureCameraUsable(viewer: Cesium.Viewer): void {
  if (cameraIsUsable(viewer)) return;
  console.warn(
    "ensureCameraUsable: camera is degenerate before a flight, recovering",
  );
  recoverCamera(viewer);
}
