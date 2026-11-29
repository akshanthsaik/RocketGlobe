import * as Cesium from "cesium";
import type { Agency } from "../../../api/types";
import { getAgencyCountsByCountry } from "../markerData";
import { agencyCountryTierFor } from "../padTiers";
import { PALETTE } from "../palette";
import { ringsForHierarchy } from "./countryBorders";

/**
 * Natural Earth 1:110m admin-0 boundaries, vendored so the globe needs no
 * network. A replacement must carry ISO_A2 for agencies-mode shading.
 */
const COUNTRY_GEOJSON_SOURCE = "/data/countries.geojson";

const LAND = Cesium.Color.fromCssColorString(PALETTE.land);
const BORDER = Cesium.Color.fromCssColorString(PALETTE.border);
const BORDER_ACTIVE = Cesium.Color.fromCssColorString(
  PALETTE.borderActive,
).withAlpha(0.7);

/**
 * Heights ladder fill < border < marker so nothing z-fights. The fill sits
 * just off the ellipsoid; any higher shows as parallax against the markers.
 */
const FILL_HEIGHT_METRES = 3_000;
const BORDER_HEIGHT_METRES = 4_000;
/** Two degrees is still finer than the 1:110m source anywhere it matters. */
const BORDER_GRANULARITY = Cesium.Math.toRadians(2);
const BORDER_WIDTH_PIXELS = 2;

export interface CountryLayer {
  countries: Cesium.GeoJsonDataSource;
  /** Country entity id to the polylines tracing its rings. */
  bordersByCountry: Map<string, Cesium.Entity[]>;
}

/**
 * Natural Earth marks some countries (France, Norway) "-99" in ISO_A2 with
 * the real code in ISO_A2_EH. "-99" is truthy, so `a || b` would never fall
 * back.
 */
function readCountryCode(entity: Cesium.Entity): string | null {
  for (const candidate of [
    entity.properties?.ISO_A2?.getValue(),
    entity.properties?.ISO_A2_EH?.getValue(),
  ]) {
    if (typeof candidate !== "string") continue;
    const code = candidate.trim().toUpperCase();
    if (code && code !== "-99") return code;
  }
  return null;
}

function stylePolygon(entity: Cesium.Entity) {
  const polygon = entity.polygon;
  if (!polygon) return;
  try {
    // Created once and only ever recoloured in place (see applyMaterialColor).
    polygon.material = new Cesium.ColorMaterialProperty(LAND);
    // polygon.outlineWidth is ignored on Windows, so borders are polylines.
    polygon.outline = new Cesium.ConstantProperty(false);
    polygon.height = new Cesium.ConstantProperty(FILL_HEIGHT_METRES);
    // GEODESIC, never RHUMB: rhumb subdivision of antimeridian-crossing
    // countries never converges and crashes a geometry worker.
    polygon.arcType = new Cesium.ConstantProperty(Cesium.ArcType.GEODESIC);
    polygon.extrudedHeight = undefined;
  } catch (error) {
    console.warn("Failed to style country polygon entity", error);
  }
}

function raiseRing(
  positions: Cesium.Cartesian3[],
  ellipsoid: Cesium.Ellipsoid,
): Cesium.Cartesian3[] {
  const scratch = new Cesium.Cartographic();
  return positions.map((position) => {
    const carto = Cesium.Cartographic.fromCartesian(
      position,
      ellipsoid,
      scratch,
    );
    if (!carto) return position;
    return Cesium.Cartesian3.fromRadians(
      carto.longitude,
      carto.latitude,
      BORDER_HEIGHT_METRES,
      ellipsoid,
    );
  });
}

/** One polyline entity per ring. Polylines honour `width` on every platform. */
function buildBorders(
  countries: Cesium.GeoJsonDataSource,
  borders: Cesium.CustomDataSource,
  ellipsoid: Cesium.Ellipsoid,
): Map<string, Cesium.Entity[]> {
  const byCountry = new Map<string, Cesium.Entity[]>();
  const time = Cesium.JulianDate.now();

  for (const country of countries.entities.values) {
    if (!country.polygon) continue;

    let rings: Cesium.Cartesian3[][];
    try {
      rings = ringsForHierarchy<Cesium.Cartesian3>(
        country.polygon.hierarchy?.getValue(time),
      );
    } catch (error) {
      console.warn("Failed to read a country polygon hierarchy", error);
      continue;
    }
    if (rings.length === 0) continue;

    const entities = rings.map((ring, index) =>
      borders.entities.add({
        id: `border-${String(country.id)}-${index}`,
        polyline: {
          positions: raiseRing(ring, ellipsoid),
          width: BORDER_WIDTH_PIXELS,
          material: new Cesium.ColorMaterialProperty(BORDER),
          // GEODESIC with granularity: straight chords across long 1:110m
          // segments sag below the surface.
          arcType: Cesium.ArcType.GEODESIC,
          granularity: BORDER_GRANULARITY,
          clampToGround: false,
        },
      }),
    );
    byCountry.set(String(country.id), entities);
  }

  return byCountry;
}

/**
 * Load fills and borders. `isCancelled` is checked after every await, since
 * the viewer can be torn down while this is suspended.
 */
export async function loadCountryLayer(
  viewer: Cesium.Viewer,
  isCancelled: () => boolean,
): Promise<CountryLayer | null> {
  // clampToGround stays false: draped ground primitives cannot carry outlines.
  const countries = await Cesium.GeoJsonDataSource.load(
    COUNTRY_GEOJSON_SOURCE,
    {
      stroke: BORDER,
      fill: Cesium.Color.TRANSPARENT,
      strokeWidth: 1,
      clampToGround: false,
      markerColor: Cesium.Color.TRANSPARENT,
    },
  );
  if (isCancelled()) return null;
  countries.entities.values.forEach(stylePolygon);

  await viewer.dataSources.add(countries);
  if (isCancelled()) return null;

  const borders = new Cesium.CustomDataSource("borders");
  const bordersByCountry = buildBorders(
    countries,
    borders,
    viewer.scene.globe.ellipsoid,
  );
  await viewer.dataSources.add(borders);
  if (isCancelled()) return null;

  return { countries, bordersByCountry };
}

const scratchMaterialColor = new Cesium.Color();

/**
 * Recolour without replacing the material: a new material property drops the
 * entity from its geometry batch. Skips unchanged colours entirely.
 */
function applyMaterialColor(
  material: Cesium.MaterialProperty | undefined,
  color: Cesium.Color,
  time: Cesium.JulianDate,
): void {
  if (!(material instanceof Cesium.ColorMaterialProperty)) return;
  const colorProperty = material.color;
  if (!(colorProperty instanceof Cesium.ConstantProperty)) return;

  const current = colorProperty.getValue(time, scratchMaterialColor);
  if (current instanceof Cesium.Color && Cesium.Color.equals(current, color)) {
    return;
  }
  colorProperty.setValue(color);
}

/** Agencies mode shades countries by agencies headquartered there. */
export function shadeCountries(layer: CountryLayer, agencies: Agency[] | null) {
  const time = Cesium.JulianDate.now();
  const counts = agencies ? getAgencyCountsByCountry(agencies) : null;

  const restyle = (
    entity: Cesium.Entity,
    fill: Cesium.Color,
    stroke: Cesium.Color,
  ) => {
    applyMaterialColor(entity.polygon?.material, fill, time);
    for (const border of layer.bordersByCountry.get(String(entity.id)) ?? []) {
      applyMaterialColor(border.polyline?.material, stroke, time);
    }
  };

  for (const entity of layer.countries.entities.values) {
    if (!entity.polygon) continue;
    if (!counts) {
      restyle(entity, LAND, BORDER);
      continue;
    }

    try {
      const code = readCountryCode(entity);
      if (!code) continue;
      const count = counts.get(code) ?? 0;
      if (count > 0) {
        const fill = Cesium.Color.fromCssColorString(
          agencyCountryTierFor(count).fill,
        );
        restyle(entity, fill, BORDER_ACTIVE);
      } else {
        restyle(entity, LAND, BORDER);
      }
    } catch (error) {
      console.warn(
        "Failed to style country entity for agency highlight",
        error,
      );
    }
  }
}
