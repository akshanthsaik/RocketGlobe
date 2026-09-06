// src/components/Globe/Globe.tsx
import { useCallback, useEffect, useRef, useState, useMemo } from "react";
import * as Cesium from "cesium";
import {
  useLaunchStore,
  getActiveLaunches,
  getTimelineLaunchesForGlobe,
  getLaunchesForRocket,
  getLaunchesForAgency,
  getLaunchYearHistogram,
} from "../../store/launchStore";
import "./Globe.css";
import { Legend } from "./Legend";
import { agencyCountryTierFor } from "./padTiers";
import {
  DEFAULT_FOCUS_PRIORITY,
  cameraIntentsEqual,
  nextFocusPriority,
  pickCameraIntent,
  resolveCameraCandidates,
  type CameraCandidates,
  type CameraIntent,
  type FocusSource,
  type PadTarget,
} from "./cameraIntent";
import {
  entityIdForHoverTarget,
  hoverTargetFromPick,
  hoverTargetsEqual,
  type HoverTarget,
} from "./hoverTarget";
import {
  AGENCY_MARKER_STYLE,
  hoveredMarkerStyle,
  padMarkerStyle,
  type MarkerStyle,
} from "./markerStyle";
import { ringsForHierarchy } from "./countryBorders";
import { GlobeStats } from "./GlobeStats";
import { GlobeControls } from "./GlobeControls";
import { PadInsetView } from "./PadInsetView";
import { PadFocusCard } from "./PadFocusCard";
import { normalizeCountryCode } from "../../lib/utils";
import type { Agency, Launch, Pad } from "../../lib/api";
import { useEntityLaunchCounts } from "../../hooks/useEntityLaunchCounts";

/**
 * Natural Earth 1:110m admin-0 boundaries, vendored into `public/data`.
 *
 * Local only: outlines are the globe's only geography, so they must not depend
 * on a network fetch. Any replacement source has to carry `ISO_A2`, which the
 * agencies-mode country shading reads.
 */
const COUNTRY_GEOJSON_SOURCE = "/data/countries.geojson";

/**
 * Natural Earth marks a handful of countries — France and Norway among them —
 * with "-99" in `ISO_A2` and puts the usable code in `ISO_A2_EH`. "-99" is a
 * truthy string, so the fallback has to be chosen by testing the value; a plain
 * `a || b` would never reach it and those countries would lose their shading.
 */
function readCountryCode(entity: Cesium.Entity): string | null {
  const candidates = [
    entity.properties?.ISO_A2?.getValue(),
    entity.properties?.ISO_A2_EH?.getValue(),
  ];

  for (const candidate of candidates) {
    if (typeof candidate !== "string") continue;
    const code = candidate.trim().toUpperCase();
    if (code && code !== "-99") return code;
  }

  return null;
}

/**
 * The globe carries no imagery. Geography is drawn as country outlines over a
 * flat ground, the same schematic language as the rest of the UI, and the app
 * therefore needs no Cesium Ion token and no network to render.
 */
/**
 * Lighting is off, so the globe is a flat fill and only reads as a sphere while
 * these three stay well separated in value: water one step above the void, land
 * one step above water. Collapse land and space together and the Earth
 * disappears into its own background; match water to space and the sphere loses
 * its silhouette, leaving land with nothing under it.
 */
const GLOBE_BASE_COLOR = Cesium.Color.fromCssColorString("#33302e");
const GLOBE_WATER_COLOR = Cesium.Color.fromCssColorString("#201e1d");
const SPACE_COLOR = Cesium.Color.fromCssColorString("#14100f");
const COUNTRY_STROKE = Cesium.Color.fromCssColorString("#8d8886");
/** Border tone for a country that has agencies in it, in agencies mode. */
const COUNTRY_ACTIVE_STROKE =
  Cesium.Color.fromCssColorString("#ff9783").withAlpha(0.7);

/**
 * Country fills are lifted just clear of the surface. At height 0 they are
 * coplanar with the ellipsoid and z-fight, dropping out in patches. The lift
 * stays small because it also shows as parallax against the pad markers at
 * grazing angles.
 */
const OUTLINE_HEIGHT_METRES = 3_000;
/**
 * Borders are stroked as polylines a step above the fill they trace.
 *
 * They cannot be `polygon.outline` + `outlineWidth`: CesiumJS documents that
 * width as "ignored on all major browsers on Windows platforms"
 * (CesiumGS/cesium#40), and Windows is this app's only shipping platform, so
 * every border would come out a 1px hairline and the design system's 2px rule
 * could never reach geography. Polylines are drawn as screen-space quads rather
 * than GL lines, so their width holds everywhere.
 *
 * This height must stay above OUTLINE_HEIGHT_METRES so the stroke does not
 * z-fight the fill it outlines, and below MARKER_HEIGHT_METRES so it cannot
 * clip markers.
 */
const BORDER_HEIGHT_METRES = 4_000;
/**
 * Angular granularity for geodesic border subdivision. At Cesium's default of
 * one degree the 177-country border set builds far more vertices than a 1:110m
 * simplification can justify; two degrees is still finer than the source data
 * anywhere it matters.
 */
const BORDER_GRANULARITY = Cesium.Math.toRadians(2);
const BORDER_WIDTH_PIXELS = 2;
// Pad/agency markers must sit above the country fill's height, not at ground
// level (0m): the fill is opaque, so at ground level it occludes part of every
// marker sprite, clipping a bite out of each dot depending on view angle.
const MARKER_HEIGHT_METRES = 5_000;

/**
 * With no imagery there is nothing to look at below roughly regional scale, so
 * the camera stops where the schematic still reads: pads separate from their
 * neighbours and coastlines legible.
 */
const MIN_ZOOM_METRES = 250_000;
/**
 * Past this the globe is a dot in an empty frame and the only way back is the
 * Reset view control. Comfortably clear of DEFAULT_CAMERA_DESTINATION's
 * 20,000km so the overview itself is never against the stop.
 */
const MAX_ZOOM_METRES = 45_000_000;
const FOCUS_ALTITUDE_METRES = 650_000;

/**
 * Straight down, but never *exactly* straight down.
 *
 * A pitch of exactly -PI/2 is the gimbal singularity: the rotation Cesium
 * derives to reach it has a degenerate axis, and at extreme latitudes that
 * degeneracy produces the "normalized result is not a number" crash
 * recoverCamera exists to repair. Every camera move passes this orientation
 * explicitly rather than letting `flyTo` or `setView` derive a nadir of its
 * own. The 0.006-degree tilt is not visible at any altitude the camera can
 * reach.
 */
const NADIR_PITCH = -(Math.PI / 2 - 1e-4);
const NADIR_ORIENTATION = {
  heading: 0.0,
  pitch: NADIR_PITCH,
  roll: 0.0,
};

// Agency labels only render below this camera distance - see the comment on
// entity.label in syncAgencies. Well past regional scale (a few thousand km,
// like viewing a single continent) so labels have room; well short of the
// 20,000km default overview, where all ~350 would overlap into mush.
const AGENCY_LABEL_MAX_DISTANCE_METRES = 3_000_000;

// Default overview camera position: where the globe starts, and where the
// Reset view control flies back to.
const DEFAULT_CAMERA_DESTINATION = Cesium.Cartesian3.fromDegrees(
  0,
  30,
  20000000,
);

/**
 * Cesium's own arc controls, which are what make a flyTo read as a flight
 * rather than a slide. `pitchAdjustHeight` is the altitude above which the
 * camera pitches to look further ahead instead of straight down, so the climb
 * and descent look like one; `maximumHeight` caps how high a flight arcs, kept
 * well under the full-overview altitude so a short pad-to-pad hop does not
 * climb as dramatically as a cross-globe one.
 */
const FLYOVER_PITCH_ADJUST_HEIGHT = FOCUS_ALTITUDE_METRES;
const FLYOVER_MAXIMUM_HEIGHT = 2_500_000;

interface PadFocusTarget {
  padName: string;
  agencyName: string | null;
}

/**
 * Shared by every "fly to a specific pad" call site (pad click, timeline
 * camera-follow, selected-launch highlight) so the arc tuning and callbacks
 * cannot drift between them.
 */
function flyToPadFocus(
  viewer: Cesium.Viewer,
  destination: Cesium.Cartesian3,
  options?: {
    duration?: number;
    onComplete?: () => void;
    onCancel?: () => void;
  },
) {
  // A destination picked at a grazing viewing angle (near the globe's limb) can
  // come back with a non-finite component, and flying to one triggers
  // CesiumJS's "normalized result is not a number" crash deep in its own tween
  // math, killing the renderer. Refuse the flight rather than rely on the
  // scene.renderError backstop in initializeViewer.
  const { x, y, z } = destination;
  if (![x, y, z].every(Number.isFinite)) {
    console.warn(
      "flyToPadFocus: destination has non-finite component, skipping flight",
      destination,
    );
    options?.onCancel?.();
    return;
  }

  // The destination being sound is only half of it - flyTo also reads the
  // camera it is flying *from*.
  ensureCameraUsable(viewer);

  try {
    viewer.camera.flyTo({
      destination,
      // Pinned rather than derived - see NADIR_PITCH.
      orientation: NADIR_ORIENTATION,
      duration: options?.duration ?? 2,
      pitchAdjustHeight: FLYOVER_PITCH_ADJUST_HEIGHT,
      maximumHeight: FLYOVER_MAXIMUM_HEIGHT,
      complete: options?.onComplete,
      cancel: options?.onCancel,
    });
  } catch (error) {
    console.error(
      "flyToPadFocus: camera.flyTo threw synchronously, recovering camera",
      error,
    );
    recoverCamera(viewer);
    options?.onCancel?.();
  }
}

/**
 * Repair a camera whose direction/up/right have gone degenerate - the
 * corruption lives directly in those raw Cartesian3 fields, not in a derived
 * cache.
 *
 * This must overwrite position/direction/up/right directly. No Cesium method
 * can do the repair, because every accessor that touches the camera -
 * positionWC, scene.pick, a flyTo's initial-heading computation, even a plain
 * camera.setView() - first calls Cesium's internal updateMembers(), which
 * normalizes those same three fields in place and throws the identical
 * "normalized result is not a number" DeveloperError when one of them is
 * zero-length or NaN. setView() included: its _setTransform() step clones
 * positionWC/directionWC/upWC to preserve continuity, so it re-throws from the
 * exact corruption it was called to fix. The frame below is therefore computed
 * independently, via Transforms.eastNorthUpToFixedFrame on a fixed destination.
 *
 * That frame is *exact* nadir, unlike NADIR_PITCH. The singularity is in
 * deriving a rotation to reach a -PI/2 pitch, not in holding that pose:
 * direction (-up) and up (north) are orthogonal here, so the frame is well
 * conditioned, and the next flight supplies its own orientation anyway.
 */
function recoverCamera(viewer: Cesium.Viewer) {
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
  // Nadir: the orientation an uncorrupted setView({ destination }) produces.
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

  // requestRenderMode is on, so Cesium only repaints in response to camera
  // methods that call requestRender() themselves (setView, flyTo, mouse
  // drag/zoom). Writing these fields directly skips all of that, so without
  // this the canvas holds the last frame painted before the corruption until
  // something unrelated happens to trigger a render.
  viewer.scene.requestRender();
}

/**
 * Is the camera in a state Cesium can still do arithmetic on?
 *
 * This reads the camera's plain mutable fields only. Never the WC getters
 * (positionWC and friends), which run the same updateMembers() normalisation
 * that throws on exactly the input this is trying to detect — asking the
 * question must not itself raise the error being asked about.
 */
function cameraIsUsable(viewer: Cesium.Viewer): boolean {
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

/**
 * Repair a degenerate camera *before* flying instead of after crashing.
 *
 * `camera.flyTo` computes the flight's starting point from the camera's
 * current state, so a camera in the state recoverCamera exists to fix makes the
 * very next flyTo throw "normalized result is not a number" from inside
 * Cesium's own tween setup, before any flight begins. Repairing first means the
 * user sees a flight rather than a hard snap to the overview plus a console
 * error.
 */
function ensureCameraUsable(viewer: Cesium.Viewer): void {
  if (cameraIsUsable(viewer)) return;

  console.warn(
    "ensureCameraUsable: camera is degenerate before a flight, recovering",
  );
  recoverCamera(viewer);
}

/**
 * Markers must be horizon-culled. MARKER_HEIGHT_METRES clears the raised
 * country fill but not the globe's own horizon: at a grazing angle a marker can
 * be geometrically behind the sphere's near-side bulge while still "elevated",
 * and Cesium depth-tests point sprites against the globe per-pixel, so one
 * straddling the limb renders as a clipped semicircle. Toggling `entity.show`
 * from a real visibility test hides those outright, which is also what makes
 * disabling the depth test on the markers that remain shown (see the point
 * graphics below) safe: only markers already known to be on the near side ever
 * reach the GPU.
 *
 * Cesium's EllipsoidalOccluder is not part of this package's public API, so the
 * test uses Occluder, built from a bounding sphere standing in for the globe.
 * This runs on every camera.changed, so it reuses the scratch values below
 * instead of allocating an Occluder, a BoundingSphere, a JulianDate and one
 * Cartesian3 per marker on each pass - both Occluder.fromBoundingSphere and
 * ConstantPositionProperty.getValue take a result object to write into.
 */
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

function updateMarkerVisibility(
  viewer: Cesium.Viewer,
  dataSources: (Cesium.CustomDataSource | null)[],
) {
  // camera.positionWC is a lazy getter that can throw the same degenerate-
  // camera DeveloperError as scene.pick (see recoverCamera), and this runs on
  // every camera.changed event, which fires constantly during a flight, so it
  // is a likely first place a corrupted camera surfaces.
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

  const ellipsoid = viewer.scene.globe.ellipsoid;
  scratchOccluderSphere.radius = ellipsoid.minimumRadius;
  const occluder = Cesium.Occluder.fromBoundingSphere(
    scratchOccluderSphere,
    cameraPosition,
    scratchOccluder,
  );
  const now = Cesium.JulianDate.now(scratchVisibilityTime);

  let changed = false;
  for (const dataSource of dataSources) {
    if (!dataSource) continue;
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

  // requestRenderMode means nothing repaints unless something asks. Only ask
  // when a marker actually flipped, so an ordinary camera move that changes no
  // visibility costs no extra frame.
  if (changed) viewer.scene.requestRender();
}

/** The one place a MarkerStyle's CSS colours become Cesium colours. */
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
 * Style a marker in place.
 *
 * Assigning a fresh `PointGraphics` makes Cesium's visualizer tear the marker's
 * primitive down and rebuild it. Setting the values inside the existing
 * constant properties is a per-instance attribute update instead. That matters
 * most for hover, which restyles on pointer movement, and for timeline
 * playback, which restyles every pad whose count changed on each tick.
 *
 * Falls back to building the graphics when they are absent or have been
 * replaced by something that is not constant, so this cannot silently no-op.
 */
function applyMarkerStyle(entity: Cesium.Entity, style: MarkerStyle) {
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
    // Safe unconditionally: updateMarkerVisibility hides anything genuinely on
    // the far side via entity.show, so a marker that reaches the GPU at all is
    // meant to be fully visible.
    disableDepthTestDistance: Number.POSITIVE_INFINITY,
  });
}

/** A marker's style, derived from the entity itself rather than from a cache. */
function markerStyleForEntity(
  entity: Cesium.Entity,
  hovered: boolean,
): MarkerStyle {
  const type = entity.properties?.type?.getValue();
  const base =
    type === "agency"
      ? AGENCY_MARKER_STYLE
      : padMarkerStyle(entity.properties?.launchCount?.getValue() ?? 0);

  return hovered ? hoveredMarkerStyle(base) : base;
}

/** Toggled on the canvas by the hover handler; styled in Globe.css. */
const HOVER_CURSOR_CLASS = "globe-hover-target";

function setHoverCursor(viewer: Cesium.Viewer, hovering: boolean): void {
  viewer.scene.canvas.classList.toggle(HOVER_CURSOR_CLASS, hovering);
}

const scratchMaterialColor = new Cesium.Color();

/**
 * Recolour a material without replacing it.
 *
 * Swapping in a new `ColorMaterialProperty` makes Cesium's geometry batch drop
 * the entity and rebuild it; mutating the colour inside the existing one is an
 * attribute update. The equality check keeps a restyle pass that changes
 * nothing — the common case when switching between two non-agency modes — from
 * touching the batch at all.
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

/** Lift a ring off the surface so its stroke does not fight the fill it traces. */
function raiseRing(
  positions: Cesium.Cartesian3[],
  ellipsoid: Cesium.Ellipsoid,
  height: number,
): Cesium.Cartesian3[] {
  const scratch = new Cesium.Cartographic();

  return positions.map((position) => {
    const carto = Cesium.Cartographic.fromCartesian(
      position,
      ellipsoid,
      scratch,
    );
    // Undefined only at the ellipsoid's centre, which no border vertex is.
    if (!carto) return position;
    return Cesium.Cartesian3.fromRadians(
      carto.longitude,
      carto.latitude,
      height,
      ellipsoid,
    );
  });
}

/**
 * Stroke every country's rings as polylines, one entity per ring.
 *
 * See BORDER_HEIGHT_METRES for why this exists rather than `polygon.outline`.
 * Returns the country-entity-id -> border-entities index that agencies-mode
 * shading uses.
 */
function buildCountryBorders(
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
          positions: raiseRing(ring, ellipsoid, BORDER_HEIGHT_METRES),
          width: BORDER_WIDTH_PIXELS,
          material: new Cesium.ColorMaterialProperty(COUNTRY_STROKE),
          // Must be GEODESIC. RHUMB crashes a geometry worker on
          // antimeridian-crossing countries (see the polygon arcType below),
          // and a straight chord is no good either: Natural Earth's 1:110m
          // simplification leaves some borders as single segments hundreds of
          // kilometres long, and a chord across one of those sags further below
          // the surface than BORDER_HEIGHT_METRES lifts it. Geodesic
          // subdivision follows the curve instead of cutting through it.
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

export function Globe() {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<Cesium.Viewer | null>(null);
  const handlerRef = useRef<Cesium.ScreenSpaceEventHandler | null>(null);
  const countriesRef = useRef<Cesium.GeoJsonDataSource | null>(null);
  const bordersDataSourceRef = useRef<Cesium.CustomDataSource | null>(null);
  // Country entity id -> the polyline entities tracing that country's rings,
  // so agencies-mode shading can recolour a country's border without
  // re-deriving which polylines belong to it.
  const bordersByCountryRef = useRef<Map<string, Cesium.Entity[]>>(new Map());
  const padsDataSourceRef = useRef<Cesium.CustomDataSource | null>(null);
  const agenciesDataSourceRef = useRef<Cesium.CustomDataSource | null>(null);
  const overlayDataSourceRef = useRef<Cesium.CustomDataSource | null>(null);
  // Camera bookkeeping, all owned by the single controller effect below.
  // `lastCameraIntent` is what was actually flown, so an unchanged intent
  // issues no second flight; `lastCandidates` and `focusPriority` carry the
  // recency ordering across renders (see nextFocusPriority); `flightToken`
  // invalidates a superseded flight's callbacks so the one that gets cancelled
  // cannot clear the focus card belonging to the flight that replaced it.
  const lastCameraIntentRef = useRef<CameraIntent | null>(null);
  const lastCandidatesRef = useRef<CameraCandidates | null>(null);
  const focusPriorityRef = useRef<FocusSource[]>([...DEFAULT_FOCUS_PRIORITY]);
  // One flight at a time, newest destination wins. See flyToPadTarget.
  const isFlyingRef = useRef(false);
  const pendingPadTargetRef = useRef<PadTarget | null>(null);
  const flightGenerationRef = useRef(0);
  // Hover bookkeeping. `hoverGeneration` drops stale pickAsync answers, which
  // can resolve after the pointer has already moved on.
  const hoverRef = useRef<HoverTarget | null>(null);
  const hoverGenerationRef = useRef(0);

  const [isReady, setIsReady] = useState(false);
  const [viewerReady, setViewerReady] = useState(false);
  // Set for the duration of a pad-focus flyTo, cleared on complete/cancel.
  // Drives the "Focusing" card and holds the pad inset back until the
  // flight actually lands, so the two don't show at once.
  const [focusTarget, setFocusTarget] = useState<PadFocusTarget | null>(null);

  // The pad the camera was last flown to, kept so the inset has something to
  // show when nothing in the store points at a pad. Selecting a rocket sets
  // only `selectedRocket`; the pad it flies to is derived here (the rocket's
  // most-used pad, see mostUsedPadIdForRocket) and exists nowhere else, so
  // without this the flight lands on a pad the inset cannot name. Deliberately
  // local rather than written back as `selectedPad`: that field means "the
  // user picked this pad" and is one of the camera's own focus sources, so
  // setting it from here would feed the camera its own output.
  const [flownPadId, setFlownPadId] = useState<number | null>(null);

  // Store slices
  const pads = useLaunchStore((state) => state.pads);
  const launches = useLaunchStore((state) => state.launches);
  const agencies = useLaunchStore((state) => state.agencies);

  const selectedLaunch = useLaunchStore((state) => state.selectedLaunch);
  const selectedPad = useLaunchStore((state) => state.selectedPad);
  const selectedRocket = useLaunchStore((state) => state.selectedRocket);
  const selectedAgency = useLaunchStore((state) => state.selectedAgency);

  const timelineDate = useLaunchStore((state) => state.timelineDate);
  const timelineEnabled = useLaunchStore((s) => s.timelineEnabled);

  const globeMode = useLaunchStore((state) => state.globeMode);
  const isLoading = useLaunchStore((state) => state.isLoading);
  const showInset = Boolean(
    (selectedLaunch || selectedPad || flownPadId !== null) &&
    !isLoading &&
    !focusTarget,
  );

  const launchTab = useLaunchStore((s) => s.launchTab);
  const searchQuery = useLaunchStore((s) => s.searchQuery);
  const padSearchQuery = useLaunchStore((s) => s.padSearchQuery);
  const statusFilter = useLaunchStore((s) => s.statusFilter);
  const agencyFilter = useLaunchStore((s) => s.agencyFilter);
  const rocketFilter = useLaunchStore((s) => s.rocketFilter);
  const countryFilter = useLaunchStore((s) => s.countryFilter);
  const orbitFilter = useLaunchStore((s) => s.orbitFilter);
  const scheduleFilter = useLaunchStore((s) => s.scheduleFilter);

  // Single source of truth for launch filtering - same helper LaunchTab.tsx
  // uses, so the sidebar list and the globe can never silently disagree.
  const filterState = useMemo(
    () => ({
      launches,
      pads,
      launchTab,
      searchQuery,
      statusFilter,
      agencyFilter,
      rocketFilter,
      countryFilter,
      orbitFilter,
      scheduleFilter,
      timelineEnabled,
      timelineDate,
    }),
    [
      launches,
      pads,
      launchTab,
      searchQuery,
      statusFilter,
      agencyFilter,
      rocketFilter,
      countryFilter,
      orbitFilter,
      scheduleFilter,
      timelineEnabled,
      timelineDate,
    ],
  );

  const activeLaunches = useMemo(
    () => getActiveLaunches(filterState),
    [filterState],
  );

  // Only meaningful in "launches" mode - every consumer below already gates
  // on globeMode itself, so this doesn't need its own globeMode check.
  const timelineLaunchesForGlobe = useMemo(
    () => getTimelineLaunchesForGlobe(filterState),
    [filterState],
  );

  // Shared with the sidebar rather than rebuilt here — same load, same maps.
  const padById = useLaunchStore((state) => state.padById);
  const agencyById = useLaunchStore((state) => state.agencyById);

  const launchesForPads = useMemo(() => {
    if (globeMode === "launches") {
      return timelineEnabled ? timelineLaunchesForGlobe : activeLaunches;
    }
    return launches;
  }, [
    globeMode,
    timelineEnabled,
    timelineLaunchesForGlobe,
    activeLaunches,
    launches,
  ]);

  const padCounts = useEntityLaunchCounts(launchesForPads, "pad_id");

  const agencyPositions = useMemo(() => {
    return computeAgencyPositions(agencies, pads, launches);
  }, [agencies, pads, launches]);

  const padsToShow = useMemo(() => {
    let filteredPads = pads;

    if (globeMode === "pads" && padSearchQuery) {
      const query = padSearchQuery.toLowerCase();
      filteredPads = filteredPads.filter((p) =>
        p.name.toLowerCase().includes(query),
      );
    }

    if (globeMode === "launches") {
      // Timeline playback keeps every pad on the globe and lets the activity
      // ramp carry the change, so pads do not appear and vanish under the
      // scrubber. Outside playback there is nothing to animate, so only pads
      // with a launch matching the current filters are worth drawing.
      if (timelineEnabled) {
        return filteredPads;
      }

      const padIds = new Set(
        activeLaunches.map((l) => l.pad_id).filter((id): id is number => !!id),
      );
      return filteredPads.filter((p) => padIds.has(p.id));
    }

    if (globeMode === "pads") return filteredPads;

    if (globeMode === "rockets" && selectedRocket) {
      const rocketLaunches = getLaunchesForRocket(launches, selectedRocket.id);
      const padIds = new Set(
        rocketLaunches.map((l) => l.pad_id).filter((id): id is number => !!id),
      );
      return filteredPads.filter((p) => padIds.has(p.id));
    }

    if (globeMode === "agencies" && selectedAgency) {
      const agencyLaunches = getLaunchesForAgency(launches, selectedAgency.id);
      const padIds = new Set(
        agencyLaunches.map((l) => l.pad_id).filter((id): id is number => !!id),
      );
      return filteredPads.filter((p) => padIds.has(p.id));
    }

    return [] as typeof pads;
  }, [
    globeMode,
    pads,
    launches,
    selectedRocket,
    selectedAgency,
    timelineEnabled,
    padSearchQuery,
    activeLaunches,
  ]);

  /**
   * Move the hover highlight, if it actually moved.
   *
   * Every marker's base style is re-derivable from its own entity properties
   * (`launchCount` for a pad, a constant for an agency), so leaving hover needs
   * no saved copy of what the marker looked like before. That is what keeps
   * this correct when a timeline tick restyles the very marker the pointer is
   * resting on.
   *
   * Stable identity: it touches refs only, so the viewer effect can depend on
   * it without ever tearing the viewer down.
   */
  const applyHover = useCallback((target: HoverTarget | null) => {
    const viewer = viewerRef.current;
    if (!viewer || viewer.isDestroyed()) return;
    if (hoverTargetsEqual(hoverRef.current, target)) return;

    const restyle = (candidate: HoverTarget | null, hovered: boolean) => {
      if (!candidate) return;
      const source =
        candidate.kind === "pad"
          ? padsDataSourceRef.current
          : agenciesDataSourceRef.current;
      const entity = source?.entities.getById(
        entityIdForHoverTarget(candidate),
      );
      if (!entity) return;
      applyMarkerStyle(entity, markerStyleForEntity(entity, hovered));
    };

    restyle(hoverRef.current, false);
    hoverRef.current = target;
    restyle(target, true);

    setHoverCursor(viewer, target !== null);
    viewer.scene.requestRender();
  }, []);

  // Cesium needs a container with a real size before it will build a viewer.
  // A ResizeObserver reports the first non-zero box and disconnects, leaving
  // nothing scheduled that could fire after unmount.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const rect = container.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      setIsReady(true);
      return;
    }

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          observer.disconnect();
          setIsReady(true);
          return;
        }
      }
    });
    observer.observe(container);

    return () => observer.disconnect();
  }, []);

  // Initialize Cesium viewer
  useEffect(() => {
    if (!isReady || !containerRef.current || viewerRef.current) return;

    // initializeViewer is async, so the cleanup below can destroy `viewer`
    // while a suspended `await` still holds a reference to it - StrictMode's
    // mount/cleanup/remount in dev makes that routine. Every await must be
    // followed by a `cancelled` check so a stale continuation stops instead of
    // calling methods on (or reporting errors from) a torn-down viewer.
    let cancelled = false;
    let viewer: Cesium.Viewer | null = null;
    let handler: Cesium.ScreenSpaceEventHandler | null = null;
    let removeCameraChangedListener: (() => void) | null = null;
    let removePointerLeaveListener: (() => void) | null = null;

    const initializeViewer = async () => {
      try {
        if (!containerRef.current) throw new Error("Container lost");

        // A bare ellipsoid: this globe loads no terrain and no imagery.
        const terrainProvider = new Cesium.EllipsoidTerrainProvider();

        viewer = new Cesium.Viewer(containerRef.current, {
          terrainProvider,
          // Without this, Cesium's Viewer constructor kicks off a network
          // request for its default Ion base imagery layer (Cesium World
          // Imagery), which this app has no token for and does not want; false
          // skips creating that layer at all.
          baseLayer: false,
          baseLayerPicker: false,
          geocoder: false,
          // Cesium's own toolbar stays disabled: it anchors top-right, where
          // GlobeControls lives, and its chrome only comes into line with the
          // rest of the UI through !important overrides. GlobeControls provides
          // the reset it would offer.
          homeButton: false,
          sceneModePicker: false,
          navigationHelpButton: false,
          animation: false,
          timeline: false,
          fullscreenButton: false,
          infoBox: false,
          selectionIndicator: false,
          shouldAnimate: false,
          // The scene repaints only when something asks, so anything that
          // changes it must call scene.requestRender().
          requestRenderMode: true,
          maximumRenderTimeChange: Infinity,
          // Nothing here ever morphs to 2D or Columbus view - the scene mode
          // picker is disabled above and no code calls morphTo*. Saying so lets
          // Cesium drop the 2D/Columbus vertex attributes it would otherwise
          // carry on every geometry it builds, which here is 177 country
          // polygons plus their borders.
          scene3DOnly: true,
          // The renderError listener below handles render-loop errors instead,
          // resuming rendering rather than leaving the viewer dead behind
          // Cesium's default error panel.
          showRenderLoopErrors: false,
        });
        if (cancelled) return;

        // The Viewer widget wires up its own click/double-click handlers, purely
        // to maintain viewer.selectedEntity/trackedEntity for the built-in info
        // box and selection indicator - both disabled above, neither read by
        // this app. They call scene.pick() with no error handling, on Cesium's
        // own ScreenSpaceEventHandler instance rather than this component's, so
        // no try/catch here can wrap them and they are an un-guardable path to
        // the degenerate-camera crash (see recoverCamera). Removing them closes
        // that path.
        viewer.screenSpaceEventHandler.removeInputAction(
          Cesium.ScreenSpaceEventType.LEFT_CLICK,
        );
        viewer.screenSpaceEventHandler.removeInputAction(
          Cesium.ScreenSpaceEventType.LEFT_DOUBLE_CLICK,
        );

        // A bad camera.flyTo can throw from inside Cesium's own per-frame tween
        // update ("normalized result is not a number"). Cesium's default on any
        // render-loop error is to set useDefaultRenderLoop to false and stop
        // rendering entirely, killing the globe until the app is reloaded, so
        // resuming here trades one glitched flight animation for the app
        // staying alive.
        viewer.scene.renderError.addEventListener((_scene, error) => {
          console.error("Cesium render error, resuming render loop", error);
          if (viewer) {
            // recoverCamera is required, not just resuming the loop: the tween
            // can write a bad value straight into camera.direction/up/right
            // before it throws, and that corruption survives cancelling the
            // flight, so the next render would read the same broken fields and
            // throw again forever. It also cancels the flight (leaving the
            // tween registered re-throws every frame) and requests the repaint
            // that useDefaultRenderLoop alone will not trigger.
            viewer.useDefaultRenderLoop = true;
            recoverCamera(viewer);
          }
        });

        const padsSource = new Cesium.CustomDataSource("pads");
        const agenciesSource = new Cesium.CustomDataSource("agencies");
        const overlaySource = new Cesium.CustomDataSource("overlay");
        await viewer.dataSources.add(padsSource);
        if (cancelled) return;
        await viewer.dataSources.add(agenciesSource);
        if (cancelled) return;
        await viewer.dataSources.add(overlaySource);
        if (cancelled) return;
        padsDataSourceRef.current = padsSource;
        agenciesDataSourceRef.current = agenciesSource;
        overlayDataSourceRef.current = overlaySource;

        // Re-run horizon visibility (see updateMarkerVisibility) whenever the
        // camera moves enough to matter. percentageChanged defaults to 0.5, so
        // the camera must move half its own frame before `changed` fires at
        // all, which is too coarse for horizon culling: markers crossing the
        // limb during a flight pop in and out several frames late. 0.1 looks
        // continuous and is still far cheaper than running this per frame.
        viewer.camera.percentageChanged = 0.1;
        removeCameraChangedListener = viewer.camera.changed.addEventListener(
          () => {
            if (viewer) {
              updateMarkerVisibility(viewer, [
                padsDataSourceRef.current,
                agenciesDataSourceRef.current,
              ]);
            }
          },
        );

        // The globe itself carries the water tone and land polygons are filled
        // with GLOBE_BASE_COLOR, which is what separates water from land and
        // from the void. Every fill assignment - here, below, and in the
        // agencies-mode effect - must agree: a country left transparent
        // disappears into the water tone.
        viewer.scene.globe.baseColor = GLOBE_WATER_COLOR;

        viewer.scene.globe.enableLighting = false;
        viewer.scene.globe.showGroundAtmosphere = false;
        if (viewer.scene.skyAtmosphere) viewer.scene.skyAtmosphere.show = false;
        if (viewer.scene.skyBox) viewer.scene.skyBox.show = false;
        if (viewer.scene.sun) viewer.scene.sun.show = false;
        if (viewer.scene.moon) viewer.scene.moon.show = false;
        viewer.scene.backgroundColor = SPACE_COLOR;

        // Fog blends distant globe toward the atmosphere colour. The
        // atmosphere is off and the ground is a flat fill, so all fog can do
        // here is wash out the far limb with a tone that belongs to no token.
        viewer.scene.fog.enabled = false;
        // Skirts exist to hide cracks between terrain tiles at differing
        // levels of detail. EllipsoidTerrainProvider has no such cracks, so
        // they are geometry drawn for nothing.
        viewer.scene.globe.showSkirts = false;
        // Terrain LOD is tuned for imagery detail this globe does not load.
        // The only thing tile density buys here is the smoothness of the
        // silhouette, and 4 (default 2) still reads as a circle at the
        // MIN_ZOOM_METRES cap while cutting the tile count substantially.
        viewer.scene.globe.maximumScreenSpaceError = 4;
        // msaaSamples stays at its default 4 - hard flat edges are what this
        // design is made of - which makes Cesium's FXAA pass a second, softer
        // pass over an already-resolved image for no gain.
        viewer.scene.postProcessStages.fxaa.enabled = false;

        const cameraController = viewer.scene.screenSpaceCameraController;
        cameraController.minimumZoomDistance = MIN_ZOOM_METRES;
        // Silently ignored unless collision detection is on, which it is by
        // default - noted because turning that off elsewhere would disable
        // this without any error.
        cameraController.maximumZoomDistance = MAX_ZOOM_METRES;
        // Stops the camera dropping below the horizon, where an unlit flat
        // ground with no imagery reads as a rendering fault rather than a
        // viewpoint.
        cameraController.maximumTiltAngle = Math.PI / 2;
        // First-person look has no use on a globe framed from above and is the
        // quickest way for a drag to leave the user pointing at empty space.
        cameraController.enableLook = false;

        viewer.camera.setView({
          destination: DEFAULT_CAMERA_DESTINATION,
          orientation: NADIR_ORIENTATION,
        });

        // Country outlines. Kept in its own try/catch: a failure here costs
        // the geography but must not take the viewer down with it — pads,
        // camera and picking all still work on a bare globe.
        try {
          // clampToGround must stay false: draped ground primitives cannot
          // carry an outline in Cesium, and the outline is the only geography
          // on this globe.
          const countries = await Cesium.GeoJsonDataSource.load(
            COUNTRY_GEOJSON_SOURCE,
            {
              stroke: COUNTRY_STROKE,
              fill: Cesium.Color.TRANSPARENT,
              strokeWidth: 1,
              clampToGround: false,
              markerColor: Cesium.Color.TRANSPARENT,
            },
          );
          if (cancelled) return;
          countries.entities.values.forEach((entity) => {
            if (entity.polygon) {
              try {
                // One ColorMaterialProperty per polygon, created here and never
                // replaced. Restyling mutates the colour inside it (see
                // applyMaterialColor): swapping in a new material property
                // makes Cesium drop the entity from its geometry batch and
                // rebuild it, where changing the colour is a per-instance
                // attribute update. With 177 polygons restyled on every mode
                // switch, that is the difference between a hitch and nothing.
                entity.polygon.material = new Cesium.ColorMaterialProperty(
                  GLOBE_BASE_COLOR,
                );
                // Borders are polylines - see BORDER_HEIGHT_METRES for why
                // polygon.outline cannot carry them on this app's platform.
                entity.polygon.outline = new Cesium.ConstantProperty(false);
                entity.polygon.height = new Cesium.ConstantProperty(
                  OUTLINE_HEIGHT_METRES,
                );
                // Must be GEODESIC, overriding GeoJsonDataSource's RHUMB
                // default. Rhumb subdivision measures the wraparound edge of an
                // antimeridian-crossing country (Russia, Fiji, the US via the
                // Aleutians) as ~360deg wide instead of the true short
                // distance, so its bisection loop never converges and crashes a
                // Cesium geometry worker with "Too many properties to
                // enumerate".
                entity.polygon.arcType = new Cesium.ConstantProperty(
                  Cesium.ArcType.GEODESIC,
                );
                // No extrudedHeight: a polygon extruded to its own height is
                // a zero-volume solid, and it is not wanted here anyway.
                entity.polygon.extrudedHeight = undefined;
              } catch (error) {
                console.warn("Failed to style country polygon entity", error);
              }
            }
          });

          await viewer.dataSources.add(countries);
          if (cancelled) return;
          countriesRef.current = countries;

          const bordersSource = new Cesium.CustomDataSource("borders");
          bordersByCountryRef.current = buildCountryBorders(
            countries,
            bordersSource,
            viewer.scene.globe.ellipsoid,
          );
          await viewer.dataSources.add(bordersSource);
          if (cancelled) return;
          bordersDataSourceRef.current = bordersSource;
        } catch (error) {
          console.error(
            `Failed to load country outlines from ${COUNTRY_GEOJSON_SOURCE}`,
            error,
          );
          countriesRef.current = null;
          bordersDataSourceRef.current = null;
          bordersByCountryRef.current = new Map();
        }

        // Click handler for pad and agency markers. The viewer is captured as a
        // local const (rather than `viewer!` inside the closure) because TS
        // cannot carry the outer null-check's narrowing into a callback that
        // runs long after this synchronous setup.
        const clickViewer = viewer;
        handler = new Cesium.ScreenSpaceEventHandler(clickViewer.scene.canvas);
        handler.setInputAction(
          (movement: Cesium.ScreenSpaceEventHandler.PositionedEvent) => {
            // scene.pick() reads the camera's direction/up/right getters, which
            // recompute lazily and throw the same "normalized result is not a
            // number" DeveloperError as a bad flyTo when the camera's transform
            // is degenerate. Every further pick then throws until the camera is
            // forced back to a valid state, so recover here rather than letting
            // an ordinary click crash the whole Globe component.
            try {
              // Same reader the hover handler uses, so the two can never
              // disagree about what counts as a pad or an agency.
              const target = hoverTargetFromPick(
                clickViewer.scene.pick(movement.position),
              );

              if (target?.kind === "pad") {
                // Flying is the camera effect's job. A globe click and a
                // sidebar pad selection both go through the store, so exactly
                // one place issues the flight.
                useLaunchStore.getState().focusPad(target.id);
              } else if (target?.kind === "agency") {
                useLaunchStore.getState().focusAgency(target.id);
              }
            } catch (error) {
              console.error(
                "Globe click handler: scene.pick threw, recovering camera",
                error,
              );
              recoverCamera(clickViewer);
            }
          },
          Cesium.ScreenSpaceEventType.LEFT_CLICK,
        );

        // Hover, which is what tells the user a marker is a target at all.
        //
        // pickAsync rather than pick (CesiumJS 1.136+): MOUSE_MOVE fires on
        // every pointer move, and a synchronous pick stalls the GPU pipeline
        // each time to read back the pick buffer. This yields and resolves on
        // a later frame instead, which is why the generation counter below is
        // needed to drop results that arrive out of order.
        handler.setInputAction(
          (movement: Cesium.ScreenSpaceEventHandler.MotionEvent) => {
            const generation = (hoverGenerationRef.current += 1);
            const position = Cesium.Cartesian2.clone(movement.endPosition);

            // pickAsync reads the camera, so it can throw the same
            // degenerate-camera DeveloperError as the click handler above.
            let pending: Promise<object | undefined>;
            try {
              pending = clickViewer.scene.pickAsync(position);
              // pickAsync resolves off a GPU fence that Cesium polls once per
              // render-loop tick and gives up on after ten of them. The fence
              // only signals once the GL command queue has actually been
              // flushed by a frame, and with `requestRenderMode` on, the scene
              // can sit rendering nothing at all after the pick is issued —
              // so without this the request reliably times out while the
              // pointer is still. Asking for one frame is what makes the async
              // path resolve rather than fail.
              clickViewer.scene.requestRender();
            } catch (error) {
              console.error(
                "Globe hover handler: scene.pickAsync threw, recovering camera",
                error,
              );
              recoverCamera(clickViewer);
              return;
            }

            pending
              .then((picked) => {
                if (clickViewer.isDestroyed()) return;
                // A newer move has already been issued; this answer is stale.
                if (hoverGenerationRef.current !== generation) return;
                applyHover(hoverTargetFromPick(picked));
              })
              .catch((error: unknown) => {
                if (clickViewer.isDestroyed()) return;
                if (hoverGenerationRef.current !== generation) return;

                // pickAsync is an `async` function, so a degenerate camera
                // arrives here as a rejection rather than as the synchronous
                // throw the click handler above catches. Retrying such a pick
                // synchronously would raise the identical error, once per
                // pointer move, so ask the camera first — cameraIsUsable reads
                // only the plain fields and cannot throw.
                if (!cameraIsUsable(clickViewer)) {
                  console.error(
                    "Globe hover handler: pick failed on a degenerate camera, recovering",
                    error,
                  );
                  recoverCamera(clickViewer);
                  applyHover(null);
                  return;
                }

                // The camera is fine, so this was the async request itself
                // giving up — read it synchronously instead rather than leave
                // the hover stuck on whatever was last under the pointer. This
                // stalls the pipeline, which is the whole thing pickAsync
                // exists to avoid, but only after the async path has failed.
                try {
                  applyHover(
                    hoverTargetFromPick(clickViewer.scene.pick(position)),
                  );
                } catch (fallbackError) {
                  console.error(
                    "Globe hover handler: fallback pick threw, recovering camera",
                    fallbackError,
                  );
                  recoverCamera(clickViewer);
                }
              });
          },
          Cesium.ScreenSpaceEventType.MOUSE_MOVE,
        );

        // MOUSE_MOVE never reports the pointer leaving the canvas, so without
        // this a marker hovered on the way out stays lit indefinitely.
        const canvas = clickViewer.scene.canvas;
        const onPointerLeave = () => {
          hoverGenerationRef.current += 1;
          applyHover(null);
        };
        canvas.addEventListener("pointerleave", onPointerLeave);
        removePointerLeaveListener = () =>
          canvas.removeEventListener("pointerleave", onPointerLeave);

        if (cancelled) return;
        viewerRef.current = viewer;
        handlerRef.current = handler;
        setViewerReady(true);
      } catch (error) {
        if (!cancelled) {
          console.error("Failed to initialize Cesium viewer", error);
          setIsReady(false);
        }
      }
    };

    initializeViewer();

    return () => {
      cancelled = true;
      removePointerLeaveListener?.();
      removePointerLeaveListener = null;
      removeCameraChangedListener?.();
      removeCameraChangedListener = null;
      if (handler && !handler.isDestroyed()) {
        handler.destroy();
        handlerRef.current = null;
      }
      if (viewer && !viewer.isDestroyed()) {
        viewer.destroy();
        viewerRef.current = null;
      }
      countriesRef.current = null;
      bordersDataSourceRef.current = null;
      bordersByCountryRef.current = new Map();
      padsDataSourceRef.current = null;
      agenciesDataSourceRef.current = null;
      overlayDataSourceRef.current = null;
      hoverRef.current = null;
      setViewerReady(false);
    };
  }, [isReady, applyHover]);

  const flyToOverview = useCallback(
    (options?: { onComplete?: () => void; onCancel?: () => void }) => {
      const viewer = viewerRef.current;
      if (!viewer) return;

      // No maximumHeight here (unlike flyToPadFocus): this flight's destination
      // is already at the full overview altitude, well above that cap.
      //
      // The destination is a fixed constant, so it cannot itself be non-finite,
      // but camera.flyTo can still throw synchronously while computing the
      // flight's initial heading from the *current* camera position.
      // ensureCameraUsable repairs that up front so the flight animates instead
      // of snapping; the catch is the backstop for anything it does not catch.
      ensureCameraUsable(viewer);

      try {
        viewer.camera.flyTo({
          destination: DEFAULT_CAMERA_DESTINATION,
          orientation: NADIR_ORIENTATION,
          duration: 1.5,
          pitchAdjustHeight: FLYOVER_PITCH_ADJUST_HEIGHT,
          complete: options?.onComplete,
          cancel: options?.onCancel,
        });
      } catch (error) {
        console.error(
          "flyToOverview: camera.flyTo threw synchronously, recovering camera",
          error,
        );
        recoverCamera(viewer);
        options?.onCancel?.();
      }
    },
    [],
  );

  // The Reset view control's handler. Deliberately takes no arguments: it is
  // wired straight to an onClick, which would otherwise pass a MouseEvent into
  // flyToOverview's options slot.
  //
  // Reset view means "back to the top", not just "point the camera outwards",
  // so it clears the state that says "you are looking at a pad" as well as
  // flying - otherwise the inset goes on describing a pad the camera is no
  // longer near. resetSidebarView is the same clear a tab switch runs (see
  // setGlobeMode), and clearing the sidebar is part of the reset rather than a
  // side effect: the detail body reads from the selection but the breadcrumb
  // reads from the view stack, so clearing one without the other shows a pad's
  // name above a pads list.
  const resetView = useCallback(() => {
    useLaunchStore.getState().resetSidebarView();
    // Explicit, though the camera effect's overview branch would reach it a
    // pass later: the inset should go on the same commit as the click.
    setFlownPadId(null);
    flyToOverview();
  }, [flyToOverview]);

  /**
   * Fly to a pad, one flight at a time.
   *
   * Only pad targets get here: an overview intent never flies (see the camera
   * effect below), so the overview is reached solely by asking for it through
   * resetView.
   *
   * Starting a flyTo while another is mid-tween makes Cesium cancel the running
   * tween, and doing that repeatedly - which is exactly what dragging the
   * timeline scrubber produces, a new destination every time the resolved pad
   * changes - leaves the camera's direction/up/right degenerate and makes the
   * *next* flight throw before it starts. Holding the newest target until the
   * current flight settles means no tween is ever interrupted and the camera
   * still ends up where the user last asked.
   */
  const flyToPadTarget = useCallback(
    (target: PadTarget) => {
      const viewer = viewerRef.current;
      if (!viewer) return;

      if (isFlyingRef.current) {
        pendingPadTargetRef.current = target;
        return;
      }

      // Only this flight's own completion may settle it. recoverCamera calls
      // cancelFlight, which can fire a previous flight's cancel callback while
      // this one is being set up; without the generation check that stale
      // callback would clear isFlyingRef underneath a flight that is actually
      // in the air, and the next target would start a competing one.
      const generation = (flightGenerationRef.current += 1);
      const settle = () => {
        if (flightGenerationRef.current !== generation) return;
        isFlyingRef.current = false;
        setFocusTarget(null);

        const pending = pendingPadTargetRef.current;
        if (pending) {
          pendingPadTargetRef.current = null;
          flyToPadTarget(pending);
        }
      };

      const pad = padById.get(target.padId);
      if (!pad) return;

      setFocusTarget({
        padName: target.padName,
        agencyName: target.agencyName,
      });
      setFlownPadId(pad.id);
      isFlyingRef.current = true;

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
    [padById],
  );

  /**
   * The globe's only camera driver.
   *
   * Every source that can move the camera (timeline follow, selected rocket,
   * selected pad, selected launch) is resolved into one intent here, and that
   * intent is compared against the last one actually flown, so a state change
   * resolving to the same pad issues no flight at all. That is what stops two
   * sources flying competing flights to the same pad and clearing each other's
   * focus card - a timeline step, for instance, sets `timelineDate` *and*
   * `selectedLaunch`.
   *
   * The decision itself lives in `cameraIntent.ts` as pure functions so it can
   * be tested without a Cesium viewer; everything here is the flying.
   */
  useEffect(() => {
    if (!viewerReady || !viewerRef.current) return;

    const candidates = resolveCameraCandidates({
      globeMode,
      selectedLaunch,
      selectedPad,
      selectedRocket,
      timelineEnabled,
      timelineLaunches: timelineLaunchesForGlobe,
      launches,
      padById,
      agencyById,
    });

    focusPriorityRef.current = nextFocusPriority(
      lastCandidatesRef.current,
      candidates,
      focusPriorityRef.current,
    );
    lastCandidatesRef.current = candidates;

    const intent = pickCameraIntent(
      candidates,
      focusPriorityRef.current,
      globeMode,
    );

    if (cameraIntentsEqual(intent, lastCameraIntentRef.current)) return;

    lastCameraIntentRef.current = intent;

    if (intent.kind === "overview") {
      // An overview intent never flies. Changing tab changes what the globe is
      // *about*, not where it is pointed, and nothing being selected is also
      // what "the user just went back up the sidebar stack" looks like - both
      // leave the camera exactly where it is. The overview is reached only by
      // asking for it, via the Reset view control (resetView -> flyToOverview).
      setFocusTarget(null);
      // Nothing is focused any more, so the last flown pad stops standing in
      // for a selection and the inset goes away with it.
      setFlownPadId(null);
      return;
    }

    flyToPadTarget(intent);
  }, [
    viewerReady,
    globeMode,
    selectedLaunch,
    selectedPad,
    selectedRocket,
    timelineEnabled,
    timelineLaunchesForGlobe,
    launches,
    padById,
    agencyById,
    flyToPadTarget,
  ]);

  // Update country highlighting when in agencies mode
  useEffect(() => {
    if (!viewerReady || !countriesRef.current) return;
    const countries = countriesRef.current;
    const bordersByCountry = bordersByCountryRef.current;
    const time = Cesium.JulianDate.now();

    // Every path below mutates the colour inside each country's existing
    // material property rather than assigning a new one - see
    // applyMaterialColor. Borders are the globe's only geography, so they stay
    // on in every mode; this effect changes fills, and the border *tone* in
    // agencies mode.
    const restyle = (
      entity: Cesium.Entity,
      fill: Cesium.Color,
      stroke: Cesium.Color,
    ) => {
      applyMaterialColor(entity.polygon?.material, fill, time);
      for (const border of bordersByCountry.get(String(entity.id)) ?? []) {
        applyMaterialColor(border.polyline?.material, stroke, time);
      }
    };

    if (globeMode !== "agencies") {
      countries.entities.values.forEach((entity) => {
        if (entity.polygon) restyle(entity, GLOBE_BASE_COLOR, COUNTRY_STROKE);
      });
      viewerRef.current?.scene.requestRender();
      return;
    }

    const counts = getAgencyCountsByCountry(agencies);

    countries.entities.values.forEach((entity) => {
      if (!entity.polygon) return;

      try {
        const iso2 = readCountryCode(entity);
        if (!iso2) return;

        const count = counts.get(iso2) ?? 0;
        if (count > 0) {
          restyle(entity, getCountryFillColor(count), COUNTRY_ACTIVE_STROKE);
        } else {
          restyle(entity, GLOBE_BASE_COLOR, COUNTRY_STROKE);
        }
      } catch (error) {
        console.warn(
          "Failed to style country entity for agency highlight",
          error,
        );
      }
    });

    viewerRef.current?.scene.requestRender();
  }, [viewerReady, globeMode, agencies]);

  // Update pad or agency entities without rebuilding the entire viewer
  useEffect(() => {
    if (!viewerReady || isLoading) return;

    const padsSource = padsDataSourceRef.current;
    const agenciesSource = agenciesDataSourceRef.current;
    if (!padsSource || !agenciesSource) return;

    const hovered = hoverRef.current;
    const hoveredEntityId = hovered ? entityIdForHoverTarget(hovered) : null;

    if (globeMode === "agencies") {
      if (padsSource.entities.values.length > 0) {
        padsSource.entities.removeAll();
      }
      syncAgencies(agenciesSource, agencyPositions, hoveredEntityId);
    } else {
      if (agenciesSource.entities.values.length > 0) {
        agenciesSource.entities.removeAll();
      }
      syncPads(padsSource, padsToShow, padCounts, hoveredEntityId);
    }

    const viewer = viewerRef.current;
    if (!viewer) return;

    // A hovered marker can be filtered or moded out from under the pointer.
    // Drop the hover rather than leaving a pointer cursor over nothing.
    if (
      hoveredEntityId &&
      !padsSource.entities.getById(hoveredEntityId) &&
      !agenciesSource.entities.getById(hoveredEntityId)
    ) {
      hoverRef.current = null;
      hoverGenerationRef.current += 1;
      setHoverCursor(viewer, false);
    }

    // New/changed entities need an initial visibility pass too, not just on
    // the next camera move.
    updateMarkerVisibility(viewer, [padsSource, agenciesSource]);
    viewer.scene.requestRender();
  }, [
    viewerReady,
    isLoading,
    globeMode,
    padsToShow,
    padCounts,
    agencyPositions,
  ]);

  // Highlight current launch during timeline mode and selected launch
  useEffect(() => {
    if (!viewerReady) return;
    const overlay = overlayDataSourceRef.current;
    if (!overlay) return;

    const highlightId = "highlight";
    const timelineId = "timeline-current";

    if (selectedLaunch?.pad_id) {
      const pad = padById.get(selectedLaunch.pad_id);
      if (pad) {
        const existing = overlay.entities.getById(highlightId);
        const entity = existing
          ? existing
          : overlay.entities.add({ id: highlightId });

        const highlightPosition = Cesium.Cartesian3.fromDegrees(
          pad.longitude,
          pad.latitude,
          MARKER_HEIGHT_METRES,
        );
        entity.position = new Cesium.ConstantPositionProperty(
          highlightPosition,
        );
        entity.point = new Cesium.PointGraphics({
          pixelSize: 22,
          color: Cesium.Color.WHITE.withAlpha(0.95),
          outlineColor: Cesium.Color.BLACK.withAlpha(0.5),
          outlineWidth: 3,
          // Safe unconditionally: updateMarkerVisibility hides anything
          // genuinely on the far side via entity.show, so a marker that
          // reaches the GPU at all is meant to be fully visible.
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
        });
      }
    } else {
      const existing = overlay.entities.getById(highlightId);
      if (existing) overlay.entities.remove(existing);
    }

    if (
      globeMode === "launches" &&
      timelineEnabled &&
      timelineDate &&
      timelineLaunchesForGlobe.length > 0
    ) {
      const currentLaunch =
        timelineLaunchesForGlobe[timelineLaunchesForGlobe.length - 1];
      if (currentLaunch?.pad_id) {
        const pad = padById.get(currentLaunch.pad_id);
        if (pad) {
          const existing = overlay.entities.getById(timelineId);
          const entity = existing
            ? existing
            : overlay.entities.add({ id: timelineId });

          const timelinePosition = Cesium.Cartesian3.fromDegrees(
            pad.longitude,
            pad.latitude,
            MARKER_HEIGHT_METRES,
          );
          entity.position = new Cesium.ConstantPositionProperty(
            timelinePosition,
          );
          entity.point = new Cesium.PointGraphics({
            pixelSize: 16,
            color: Cesium.Color.WHITE.withAlpha(0.8),
            outlineColor: Cesium.Color.BLACK.withAlpha(0.4),
            outlineWidth: 2,
            disableDepthTestDistance: Number.POSITIVE_INFINITY,
          });
        }
      }
    } else {
      const existing = overlay.entities.getById(timelineId);
      if (existing) overlay.entities.remove(existing);
    }

    viewerRef.current?.scene.requestRender();
  }, [
    viewerReady,
    selectedLaunch,
    padById,
    globeMode,
    timelineEnabled,
    timelineDate,
    timelineLaunchesForGlobe,
  ]);

  // The pad the inset describes: whatever the selection points at, falling
  // back to the pad the camera was last flown to (see flownPadId).
  const insetPad = selectedLaunch?.pad_id
    ? padById.get(selectedLaunch.pad_id)
    : (selectedPad ??
      (flownPadId === null ? null : padById.get(flownPadId)) ??
      null);

  // Reuses the store's histogram rather than a second implementation - it
  // already fills gap years with zero, which is what makes a pad that stopped
  // flying look different from one that never paused.
  const insetHistory = useMemo(
    () =>
      insetPad
        ? getLaunchYearHistogram(
            launches.filter((launch) => launch.pad_id === insetPad.id),
          )
        : [],
    [launches, insetPad],
  );

  return (
    <div className="globe-container">
      <div ref={containerRef} className="cesium-viewer" />
      <div className="globe-overlays">
        <GlobeStats />
        <GlobeControls onResetView={resetView} />

        <Legend mode={globeMode} />

        {/* While a pad-focus flight is in the air, shown in place of the
            inset it hands off to on arrival (see showInset above). */}
        {focusTarget && (
          <PadFocusCard
            padName={focusTarget.padName}
            agencyName={focusTarget.agencyName}
          />
        )}

        {/* Close-up card for the selected launch's pad, including during
            timeline playback (selectedLaunch updates on every step), or for
            a pad selected directly with no launch in context. Falling back to
            the pad the camera was flown to is what gives a rocket flyover an
            inset: selecting a rocket names no pad in the store, so without it
            the flight lands and nothing describes where. */}
        {showInset && (
          <PadInsetView
            pad={insetPad}
            launch={selectedLaunch}
            history={insetHistory}
          />
        )}
      </div>

      {!viewerReady && (
        <div className="globe-loading-overlay">
          <div className="loading-spinner" />
          <div className="loading-text">Initializing globe...</div>
        </div>
      )}
    </div>
  );
}

// ===== HELPER FUNCTIONS =====

function getAgencyCountsByCountry(agencies: Agency[]): Map<string, number> {
  const map = new Map<string, number>();

  agencies.forEach((a) => {
    if (!a.country_code || a.country_code === "???") return;
    const normalized = normalizeCountryCode(a.country_code);
    if (!normalized) return;
    map.set(normalized, (map.get(normalized) || 0) + 1);
  });

  return map;
}

// ===== RENDERING FUNCTIONS =====

type AgencyPosition = {
  id: number;
  name: string;
  abbrev?: string | null;
  latitude: number;
  longitude: number;
};

function computeAgencyPositions(
  agencies: Agency[],
  pads: Pad[],
  launches: Launch[],
): AgencyPosition[] {
  const padById = new Map<number, Pad>();
  pads.forEach((pad) => {
    padById.set(pad.id, pad);
  });

  const agg = new Map<
    number,
    { sumLat: number; sumLon: number; count: number; padIds: Set<number> }
  >();

  for (const launch of launches) {
    if (!launch.agency_id || !launch.pad_id) continue;
    const pad = padById.get(launch.pad_id);
    if (!pad) continue;

    let entry = agg.get(launch.agency_id);
    if (!entry) {
      entry = { sumLat: 0, sumLon: 0, count: 0, padIds: new Set<number>() };
      agg.set(launch.agency_id, entry);
    }

    if (entry.padIds.has(pad.id)) continue;
    entry.padIds.add(pad.id);
    entry.sumLat += pad.latitude;
    entry.sumLon += pad.longitude;
    entry.count += 1;
  }

  const positions: AgencyPosition[] = [];
  for (const agency of agencies) {
    const entry = agg.get(agency.id);
    if (!entry || entry.count === 0) continue;

    positions.push({
      id: agency.id,
      name: agency.name,
      abbrev: agency.abbrev,
      latitude: entry.sumLat / entry.count,
      longitude: entry.sumLon / entry.count,
    });
  }

  return positions;
}

function syncPads(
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

    // During timeline playback this runs every tick since padCounts is a
    // fresh Map each time, but most individual pads' counts haven't
    // actually changed - skip restyling those, rather than rebuilding every
    // pad's style every tick. It is also what lets a hovered pad keep its
    // hover styling across a tick that did not touch it.
    if (existing) {
      const prevCount = existing.properties?.launchCount?.getValue();
      if (prevCount === launchCount) {
        continue;
      }
    }

    const entity = existing
      ? existing
      : dataSource.entities.add({ id: entityId });

    entity.name = pad.name;
    const padPosition = Cesium.Cartesian3.fromDegrees(
      pad.longitude,
      pad.latitude,
      MARKER_HEIGHT_METRES,
    );
    entity.position = new Cesium.ConstantPositionProperty(padPosition);
    entity.properties = new Cesium.PropertyBag({
      type: "pad",
      padId: pad.id,
      padName: pad.name,
      launchCount,
    });
    // Styled from the properties just written, so the hovered pad keeps its
    // ring even on the tick its own count changes.
    applyMarkerStyle(
      entity,
      markerStyleForEntity(entity, entityId === hoveredEntityId),
    );
  }

  const toRemove = dataSource.entities.values.filter(
    (entity) => !wanted.has(String(entity.id)),
  );
  toRemove.forEach((entity) => dataSource.entities.remove(entity));
}

function syncAgencies(
  dataSource: Cesium.CustomDataSource,
  agencies: AgencyPosition[],
  hoveredEntityId: string | null,
) {
  const wanted = new Set<string>();

  for (const agency of agencies) {
    const entityId = `agency-${agency.id}`;
    wanted.add(entityId);

    const existing = dataSource.entities.getById(entityId);
    const entity = existing
      ? existing
      : dataSource.entities.add({ id: entityId });

    entity.name = agency.name;
    const agencyPosition = Cesium.Cartesian3.fromDegrees(
      agency.longitude,
      agency.latitude,
      MARKER_HEIGHT_METRES,
    );
    entity.position = new Cesium.ConstantPositionProperty(agencyPosition);
    applyMarkerStyle(
      entity,
      entityId === hoveredEntityId
        ? hoveredMarkerStyle(AGENCY_MARKER_STYLE)
        : AGENCY_MARKER_STYLE,
    );
    entity.label = new Cesium.LabelGraphics({
      text: agency.abbrev || agency.name,
      // Archivo only: it is the single family this app self-hosts (theme.css),
      // and naming anything else here falls back silently to the browser
      // default sans, which reads thin and small next to the rest of the UI.
      font: "bold 15px Archivo, sans-serif",
      fillColor: Cesium.Color.WHITE.withAlpha(0.9),
      outlineColor: Cesium.Color.BLACK.withAlpha(0.6),
      outlineWidth: 3,
      style: Cesium.LabelStyle.FILL_AND_OUTLINE,
      verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
      pixelOffset: new Cesium.Cartesian2(0, -18),
      scale: 1,
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
      // Cesium's Entity API has no built-in label-collision decluttering -
      // with ~350 agencies, showing every label at the default 20,000km
      // overview (DEFAULT_CAMERA_DESTINATION) is unreadable mush in dense
      // regions. Labels only render once the camera is within regional
      // range; points (below) stay visible at every zoom so the overview
      // still shows where agencies are, just without the text pile-up.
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

  const toRemove = dataSource.entities.values.filter(
    (entity) => !wanted.has(String(entity.id)),
  );
  toRemove.forEach((entity) => dataSource.entities.remove(entity));
}

/**
 * Country shading in agencies mode: solid fills from the same accent ramp the
 * pad markers use (padTiers.ts), so country shading and pad-activity shading
 * read as one system and neither depends on the tone underneath.
 */
function getCountryFillColor(count: number): Cesium.Color {
  return Cesium.Color.fromCssColorString(agencyCountryTierFor(count).fill);
}
