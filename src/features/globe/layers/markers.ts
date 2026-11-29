import * as Cesium from "cesium";
import type { Pad } from "../../../api/types";
import {
  AGENCY_MARKER_STYLE,
  hoveredMarkerStyle,
  padMarkerStyle,
  type MarkerStyle,
} from "../markerStyle";
import type { AgencyPosition } from "../markerData";
import { recoverCamera } from "../camera/cameraSafety";

/** Above the country fill and borders, or the opaque fill clips each marker. */
export const MARKER_HEIGHT_METRES = 5_000;

/** Agency labels appear only at regional range; at the overview ~350 overlap. */
const AGENCY_LABEL_MAX_DISTANCE_METRES = 3_000_000;

function markerColors(style: MarkerStyle) {
  return {
    color:
      style.fill === null
        ? Cesium.Color.TRANSPARENT
        : Cesium.Color.fromCssColorString(style.fill).withAlpha(
            style.fillAlpha,
          ),
    outlineColor: Cesium.Color.fromCssColorString(style.outline).withAlpha(
      style.outlineAlpha,
    ),
  };
}

/**
 * Style a marker in place. Replacing its PointGraphics makes Cesium rebuild
 * the primitive; setting values inside the existing constant properties is an
 * attribute update, which matters for hover and for timeline ticks.
 */
export function applyMarkerStyle(entity: Cesium.Entity, style: MarkerStyle) {
  const { color, outlineColor } = markerColors(style);
  const point = entity.point;

  const pixelSize = point?.pixelSize;
  const pointColor = point?.color;
  const pointOutlineColor = point?.outlineColor;
  const outlineWidth = point?.outlineWidth;

  if (
    pixelSize instanceof Cesium.ConstantProperty &&
    pointColor instanceof Cesium.ConstantProperty &&
    pointOutlineColor instanceof Cesium.ConstantProperty &&
    outlineWidth instanceof Cesium.ConstantProperty
  ) {
    pixelSize.setValue(style.pixelSize);
    pointColor.setValue(color);
    pointOutlineColor.setValue(outlineColor);
    outlineWidth.setValue(style.outlineWidth);
    return;
  }

  entity.point = new Cesium.PointGraphics({
    pixelSize: style.pixelSize,
    color,
    outlineColor,
    outlineWidth: style.outlineWidth,
    // Safe because updateMarkerVisibility already hides far-side markers.
    disableDepthTestDistance: Number.POSITIVE_INFINITY,
  });
}

/** Derived from the entity itself, so leaving hover needs no saved style. */
export function markerStyleForEntity(
  entity: Cesium.Entity,
  hovered: boolean,
): MarkerStyle {
  const base =
    entity.properties?.type?.getValue() === "agency"
      ? AGENCY_MARKER_STYLE
      : padMarkerStyle(entity.properties?.launchCount?.getValue() ?? 0);
  return hovered ? hoveredMarkerStyle(base) : base;
}

// Reused on every camera.changed instead of allocating per pass.
const scratchOccluderSphere = new Cesium.BoundingSphere(
  Cesium.Cartesian3.ZERO,
  1,
);
const scratchOccluder = new Cesium.Occluder(
  scratchOccluderSphere,
  Cesium.Cartesian3.UNIT_X,
);
const scratchMarkerPosition = new Cesium.Cartesian3();
const scratchVisibilityTime = new Cesium.JulianDate();

/**
 * Horizon-cull markers by toggling `entity.show`. Depth testing alone clips a
 * marker straddling the limb into a semicircle, and culling here is what
 * makes disabling the depth test on visible markers safe.
 */
export function updateMarkerVisibility(
  viewer: Cesium.Viewer,
  dataSources: Cesium.CustomDataSource[],
) {
  let cameraPosition: Cesium.Cartesian3;
  try {
    cameraPosition = viewer.camera.positionWC;
  } catch (error) {
    console.error(
      "updateMarkerVisibility: reading camera.positionWC threw, recovering camera",
      error,
    );
    recoverCamera(viewer);
    return;
  }

  scratchOccluderSphere.radius = viewer.scene.globe.ellipsoid.minimumRadius;
  const occluder = Cesium.Occluder.fromBoundingSphere(
    scratchOccluderSphere,
    cameraPosition,
    scratchOccluder,
  );
  const now = Cesium.JulianDate.now(scratchVisibilityTime);

  let changed = false;
  for (const dataSource of dataSources) {
    for (const entity of dataSource.entities.values) {
      const position = entity.position?.getValue(now, scratchMarkerPosition);
      if (!position) continue;
      const visible = occluder.isPointVisible(position);
      if (entity.show !== visible) {
        entity.show = visible;
        changed = true;
      }
    }
  }

  // Only spend a frame when a marker actually flipped.
  if (changed) viewer.scene.requestRender();
}

function removeUnwanted(
  dataSource: Cesium.CustomDataSource,
  wanted: Set<string>,
) {
  dataSource.entities.values
    .filter((entity) => !wanted.has(String(entity.id)))
    .forEach((entity) => dataSource.entities.remove(entity));
}

const markerPosition = (latitude: number, longitude: number) =>
  new Cesium.ConstantPositionProperty(
    Cesium.Cartesian3.fromDegrees(longitude, latitude, MARKER_HEIGHT_METRES),
  );

export function syncPads(
  dataSource: Cesium.CustomDataSource,
  pads: Pad[],
  padCounts: Map<number, number>,
  hoveredEntityId: string | null,
) {
  const wanted = new Set<string>();

  for (const pad of pads) {
    const entityId = `pad-${pad.id}`;
    wanted.add(entityId);

    const launchCount = padCounts.get(pad.id) || 0;
    const existing = dataSource.entities.getById(entityId);

    // Timeline ticks rebuild padCounts every step; skip pads whose count held,
    // which also keeps a hovered pad's styling across the tick.
    if (existing?.properties?.launchCount?.getValue() === launchCount) continue;

    const entity = existing ?? dataSource.entities.add({ id: entityId });
    entity.name = pad.name;
    entity.position = markerPosition(pad.latitude, pad.longitude);
    entity.properties = new Cesium.PropertyBag({
      type: "pad",
      padId: pad.id,
      padName: pad.name,
      launchCount,
    });
    applyMarkerStyle(
      entity,
      markerStyleForEntity(entity, entityId === hoveredEntityId),
    );
  }

  removeUnwanted(dataSource, wanted);
}

export function syncAgencies(
  dataSource: Cesium.CustomDataSource,
  agencies: AgencyPosition[],
  hoveredEntityId: string | null,
) {
  const wanted = new Set<string>();

  for (const agency of agencies) {
    const entityId = `agency-${agency.id}`;
    wanted.add(entityId);

    const entity =
      dataSource.entities.getById(entityId) ??
      dataSource.entities.add({ id: entityId });
    entity.name = agency.name;
    entity.position = markerPosition(agency.latitude, agency.longitude);
    applyMarkerStyle(
      entity,
      entityId === hoveredEntityId
        ? hoveredMarkerStyle(AGENCY_MARKER_STYLE)
        : AGENCY_MARKER_STYLE,
    );
    entity.label = new Cesium.LabelGraphics({
      text: agency.abbrev || agency.name,
      // Archivo is the only self-hosted family; anything else falls back silently.
      font: "bold 15px Archivo, sans-serif",
      fillColor: Cesium.Color.WHITE.withAlpha(0.9),
      outlineColor: Cesium.Color.BLACK.withAlpha(0.6),
      outlineWidth: 3,
      style: Cesium.LabelStyle.FILL_AND_OUTLINE,
      verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
      pixelOffset: new Cesium.Cartesian2(0, -18),
      scale: 1,
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
      distanceDisplayCondition: new Cesium.DistanceDisplayCondition(
        0,
        AGENCY_LABEL_MAX_DISTANCE_METRES,
      ),
    });
    entity.properties = new Cesium.PropertyBag({
      type: "agency",
      agencyId: agency.id,
      agencyName: agency.name,
    });
  }

  removeUnwanted(dataSource, wanted);
}
