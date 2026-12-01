import * as Cesium from "cesium";
import { PALETTE } from "../palette";
import { graticuleLines } from "./graticuleLines";

const COARSE_STEP_DEGREES = 30;
const FINE_STEP_DEGREES = 10;
/** Below this camera height a 30° grid leaves the view with no lines in it. */
const FINE_BELOW_METRES = 8_000_000;
/**
 * Below the country fill (3,000 m), so the grid shows over the oceans and the
 * opaque land covers it; above the ellipsoid, so it never z-fights the water.
 */
const HEIGHT_METRES = 2_000;
const WIDTH_PIXELS = 1;
const MAJOR_ALPHA = 0.14;
const MINOR_ALPHA = 0.07;

function material(alpha: number) {
  return new Cesium.ColorMaterialProperty(
    Cesium.Color.fromCssColorString(PALETTE.border).withAlpha(alpha),
  );
}

/** Lines every `stepDegrees`; those on a 30° multiple are drawn as major. */
function buildGrid(stepDegrees: number): Cesium.CustomDataSource {
  const source = new Cesium.CustomDataSource(`graticule-${stepDegrees}`);
  const major = material(MAJOR_ALPHA);
  const minor = material(MINOR_ALPHA);

  for (const { kind, degrees, points } of graticuleLines(stepDegrees)) {
    source.entities.add({
      id: `graticule-${stepDegrees}-${kind}-${degrees}`,
      polyline: {
        positions: Cesium.Cartesian3.fromDegreesArrayHeights(
          points.flatMap(([longitude, latitude]) => [
            longitude,
            latitude,
            HEIGHT_METRES,
          ]),
        ),
        width: WIDTH_PIXELS,
        material: degrees % COARSE_STEP_DEGREES === 0 ? major : minor,
        // Same reasons as the borders: RHUMB breaks across the antimeridian and
        // straight chords sag below the surface.
        arcType: Cesium.ArcType.GEODESIC,
        clampToGround: false,
      },
    });
  }
  return source;
}

/**
 * A latitude/longitude grid that turns finer when the camera comes close.
 * Lines that curve and crowd towards the limb make a flat-shaded globe read as
 * a sphere. Both grids are built once; zooming only swaps which one shows.
 * Returns a disposer for the camera listener.
 */
export async function addGraticule(viewer: Cesium.Viewer): Promise<() => void> {
  const coarse = buildGrid(COARSE_STEP_DEGREES);
  const fine = buildGrid(FINE_STEP_DEGREES);

  const showFineWhenClose = () => {
    const close = viewer.camera.positionCartographic.height < FINE_BELOW_METRES;
    if (fine.show === close && coarse.show === !close) return;
    fine.show = close;
    coarse.show = !close;
    viewer.scene.requestRender();
  };

  showFineWhenClose();
  await viewer.dataSources.add(coarse);
  await viewer.dataSources.add(fine);
  return viewer.camera.changed.addEventListener(showFineWhenClose);
}
