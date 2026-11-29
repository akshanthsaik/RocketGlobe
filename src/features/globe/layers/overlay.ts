import * as Cesium from "cesium";
import type { Pad } from "../../../api/types";
import { MARKER_HEIGHT_METRES } from "./markers";

interface Highlight {
  id: string;
  pixelSize: number;
  alpha: number;
  outlineAlpha: number;
  outlineWidth: number;
}

/** The selected launch's pad. */
const SELECTED: Highlight = {
  id: "highlight",
  pixelSize: 22,
  alpha: 0.95,
  outlineAlpha: 0.5,
  outlineWidth: 3,
};

/** The launch the timeline currently sits on. */
const TIMELINE: Highlight = {
  id: "timeline-current",
  pixelSize: 16,
  alpha: 0.8,
  outlineAlpha: 0.4,
  outlineWidth: 2,
};

function setHighlight(
  overlay: Cesium.CustomDataSource,
  highlight: Highlight,
  pad: Pad | null | undefined,
) {
  const existing = overlay.entities.getById(highlight.id);
  if (!pad) {
    if (existing) overlay.entities.remove(existing);
    return;
  }

  const entity = existing ?? overlay.entities.add({ id: highlight.id });
  entity.position = new Cesium.ConstantPositionProperty(
    Cesium.Cartesian3.fromDegrees(
      pad.longitude,
      pad.latitude,
      MARKER_HEIGHT_METRES,
    ),
  );
  entity.point = new Cesium.PointGraphics({
    pixelSize: highlight.pixelSize,
    color: Cesium.Color.WHITE.withAlpha(highlight.alpha),
    outlineColor: Cesium.Color.BLACK.withAlpha(highlight.outlineAlpha),
    outlineWidth: highlight.outlineWidth,
    disableDepthTestDistance: Number.POSITIVE_INFINITY,
  });
}

/** `undefined` leaves a highlight as it is; `null` removes it. */
export function updateOverlay(
  overlay: Cesium.CustomDataSource,
  selectedPad: Pad | null | undefined,
  timelinePad: Pad | null | undefined,
) {
  if (selectedPad !== undefined) setHighlight(overlay, SELECTED, selectedPad);
  if (timelinePad !== undefined) setHighlight(overlay, TIMELINE, timelinePad);
}
