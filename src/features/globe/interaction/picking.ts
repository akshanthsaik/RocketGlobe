import * as Cesium from "cesium";
import { cameraIsUsable, recoverCamera } from "../camera/cameraSafety";
import { applyMarkerStyle, markerStyleForEntity } from "../layers/markers";
import {
  entityIdForHoverTarget,
  hoverTargetFromPick,
  hoverTargetsEqual,
  type HoverTarget,
} from "./hoverTarget";

/** Toggled on the canvas while a marker is under the pointer; see Globe.css. */
const HOVER_CURSOR_CLASS = "globe-hover-target";

interface MarkerSources {
  pads: Cesium.CustomDataSource;
  agencies: Cesium.CustomDataSource;
}

export interface HoverController {
  apply: (target: HoverTarget | null) => void;
  hoveredEntityId: () => string | null;
  /** Forget a hover whose marker no longer exists, without restyling. */
  drop: () => void;
  /** Bumped on every pointer move so late async picks can be discarded. */
  nextGeneration: () => number;
  isCurrent: (generation: number) => boolean;
}

export function createHoverController(
  viewer: Cesium.Viewer,
  sources: MarkerSources,
): HoverController {
  let hovered: HoverTarget | null = null;
  let generation = 0;

  const setCursor = (on: boolean) =>
    viewer.scene.canvas.classList.toggle(HOVER_CURSOR_CLASS, on);

  const restyle = (target: HoverTarget | null, isHovered: boolean) => {
    if (!target) return;
    const source = target.kind === "pad" ? sources.pads : sources.agencies;
    const entity = source.entities.getById(entityIdForHoverTarget(target));
    if (entity)
      applyMarkerStyle(entity, markerStyleForEntity(entity, isHovered));
  };

  return {
    apply: (target) => {
      if (viewer.isDestroyed() || hoverTargetsEqual(hovered, target)) return;
      restyle(hovered, false);
      hovered = target;
      restyle(target, true);
      setCursor(target !== null);
      viewer.scene.requestRender();
    },
    hoveredEntityId: () => (hovered ? entityIdForHoverTarget(hovered) : null),
    drop: () => {
      hovered = null;
      generation += 1;
      setCursor(false);
    },
    nextGeneration: () => (generation += 1),
    isCurrent: (candidate) => candidate === generation,
  };
}

interface PickHandlers {
  onPad: (padId: number) => void;
  onAgency: (agencyId: number) => void;
}

/**
 * Click and hover picking. Every pick reads the camera and can throw the
 * degenerate-camera error, so each path recovers the camera instead of
 * letting a pointer event crash the globe. Returns a disposer.
 */
export function installPicking(
  viewer: Cesium.Viewer,
  hover: HoverController,
  handlers: PickHandlers,
): () => void {
  const handler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);

  handler.setInputAction(
    (movement: Cesium.ScreenSpaceEventHandler.PositionedEvent) => {
      try {
        const target = hoverTargetFromPick(
          viewer.scene.pick(movement.position),
        );
        if (target?.kind === "pad") handlers.onPad(target.id);
        else if (target?.kind === "agency") handlers.onAgency(target.id);
      } catch (error) {
        console.error(
          "Globe click handler: scene.pick threw, recovering camera",
          error,
        );
        recoverCamera(viewer);
      }
    },
    Cesium.ScreenSpaceEventType.LEFT_CLICK,
  );

  // pickAsync avoids stalling the GPU on every pointer move.
  handler.setInputAction(
    (movement: Cesium.ScreenSpaceEventHandler.MotionEvent) => {
      const generation = hover.nextGeneration();
      const position = Cesium.Cartesian2.clone(movement.endPosition);

      let pending: Promise<object | undefined>;
      try {
        pending = viewer.scene.pickAsync(position);
        // The async pick resolves off a fence polled per rendered frame; with
        // requestRenderMode nothing may render, so ask for one frame.
        viewer.scene.requestRender();
      } catch (error) {
        console.error(
          "Globe hover handler: scene.pickAsync threw, recovering camera",
          error,
        );
        recoverCamera(viewer);
        return;
      }

      pending
        .then((picked) => {
          if (viewer.isDestroyed() || !hover.isCurrent(generation)) return;
          hover.apply(hoverTargetFromPick(picked));
        })
        .catch((error: unknown) => {
          if (viewer.isDestroyed() || !hover.isCurrent(generation)) return;

          if (!cameraIsUsable(viewer)) {
            console.error(
              "Globe hover handler: pick failed on a degenerate camera, recovering",
              error,
            );
            recoverCamera(viewer);
            hover.apply(null);
            return;
          }

          // The async request itself gave up; fall back to a synchronous pick
          // rather than leave the hover stuck.
          try {
            hover.apply(hoverTargetFromPick(viewer.scene.pick(position)));
          } catch (fallbackError) {
            console.error(
              "Globe hover handler: fallback pick threw, recovering camera",
              fallbackError,
            );
            recoverCamera(viewer);
          }
        });
    },
    Cesium.ScreenSpaceEventType.MOUSE_MOVE,
  );

  // MOUSE_MOVE never reports leaving the canvas.
  const canvas = viewer.scene.canvas;
  const onPointerLeave = () => {
    hover.nextGeneration();
    hover.apply(null);
  };
  canvas.addEventListener("pointerleave", onPointerLeave);

  return () => {
    canvas.removeEventListener("pointerleave", onPointerLeave);
    if (!handler.isDestroyed()) handler.destroy();
  };
}
