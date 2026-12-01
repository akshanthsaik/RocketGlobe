import * as Cesium from "cesium";
import { PALETTE } from "../palette";
import {
  DEFAULT_CAMERA_DESTINATION,
  NADIR_ORIENTATION,
  recoverCamera,
} from "../camera/cameraSafety";

/** Below regional scale there is nothing to see on a globe with no imagery. */
const MIN_ZOOM_METRES = 250_000;
/** Clear of the 20,000 km overview, so the overview is never against the stop. */
const MAX_ZOOM_METRES = 45_000_000;

/**
 * A bare viewer: no imagery, no terrain, no Ion token, no Cesium widgets.
 *
 * Every data-bind widget stays disabled: the release CSP withholds
 * 'unsafe-eval', which Knockout bindings would need.
 */
export function createViewer(container: HTMLElement): Cesium.Viewer {
  const viewer = new Cesium.Viewer(container, {
    terrainProvider: new Cesium.EllipsoidTerrainProvider(),
    // false skips the default Ion imagery layer and its network request.
    baseLayer: false,
    baseLayerPicker: false,
    geocoder: false,
    // GlobeControls owns the top-right corner where the toolbar would sit.
    homeButton: false,
    sceneModePicker: false,
    navigationHelpButton: false,
    animation: false,
    timeline: false,
    fullscreenButton: false,
    infoBox: false,
    selectionIndicator: false,
    shouldAnimate: false,
    // Nothing repaints unless asked: every scene change must requestRender().
    requestRenderMode: true,
    maximumRenderTimeChange: Infinity,
    scene3DOnly: true,
    showRenderLoopErrors: false,
    // An alpha canvas lets the CSS gradient behind it show through as space.
    contextOptions: { webgl: { alpha: true } },
  });

  // The Viewer's own click handlers call scene.pick unguarded and only serve
  // the disabled info box and selection indicator.
  viewer.screenSpaceEventHandler.removeInputAction(
    Cesium.ScreenSpaceEventType.LEFT_CLICK,
  );
  viewer.screenSpaceEventHandler.removeInputAction(
    Cesium.ScreenSpaceEventType.LEFT_DOUBLE_CLICK,
  );

  // Cesium stops rendering on any render-loop error. A bad flight tween can
  // also corrupt the camera, so recover it or the next frame throws again.
  viewer.scene.renderError.addEventListener((_scene, error) => {
    console.error("Cesium render error, resuming render loop", error);
    viewer.useDefaultRenderLoop = true;
    recoverCamera(viewer);
  });

  configureScene(viewer.scene);
  configureCameraController(viewer.scene.screenSpaceCameraController);

  viewer.camera.setView({
    destination: DEFAULT_CAMERA_DESTINATION,
    orientation: NADIR_ORIENTATION,
  });

  return viewer;
}

/**
 * The limb glow: Cesium's sky atmosphere, turned from its default blue to the
 * warm orange of the space gradient behind it, mostly desaturated and dimmed so it
 * reads as an edge rather than as sky. Without lighting it is lit evenly. The
 * hue shift is a fraction of a full turn: Cesium's blue (~210°) round to orange
 * (~20°).
 */
const ATMOSPHERE_HUE_SHIFT = 0.47;
const ATMOSPHERE_SATURATION_SHIFT = -0.6;
const ATMOSPHERE_BRIGHTNESS_SHIFT = -0.55;

function configureScene(scene: Cesium.Scene) {
  // The globe carries the water tone; land polygons are filled on top.
  scene.globe.baseColor = Cesium.Color.fromCssColorString(PALETTE.water);
  // Space is the container's CSS gradient (Globe.css), seen through the canvas.
  scene.backgroundColor = Cesium.Color.TRANSPARENT;

  scene.globe.enableLighting = false;
  scene.globe.showGroundAtmosphere = false;
  if (scene.skyAtmosphere) {
    scene.skyAtmosphere.show = true;
    scene.skyAtmosphere.hueShift = ATMOSPHERE_HUE_SHIFT;
    scene.skyAtmosphere.saturationShift = ATMOSPHERE_SATURATION_SHIFT;
    scene.skyAtmosphere.brightnessShift = ATMOSPHERE_BRIGHTNESS_SHIFT;
  }
  if (scene.skyBox) scene.skyBox.show = false;
  if (scene.sun) scene.sun.show = false;
  if (scene.moon) scene.moon.show = false;
  scene.fog.enabled = false;

  // Skirts hide cracks between terrain tiles; a bare ellipsoid has none.
  scene.globe.showSkirts = false;
  // Tile density only buys silhouette smoothness here; 4 still reads round.
  scene.globe.maximumScreenSpaceError = 4;
  // MSAA already resolves the hard flat edges; FXAA would only soften them.
  scene.postProcessStages.fxaa.enabled = false;
}

function configureCameraController(
  controller: Cesium.ScreenSpaceCameraController,
) {
  controller.minimumZoomDistance = MIN_ZOOM_METRES;
  // Only honoured while collision detection is on (the default).
  controller.maximumZoomDistance = MAX_ZOOM_METRES;
  // Below the horizon an unlit ground reads as a rendering fault.
  controller.maximumTiltAngle = Math.PI / 2;
  controller.enableLook = false;
}
