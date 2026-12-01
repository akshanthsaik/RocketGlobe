import { useEffect, useRef, useState } from "react";

/** Below this the lists truncate too hard to use. */
const MIN_WIDTH_PX = 280;
/** The globe stays the main view: the sidebar never takes more than half. */
const MAX_FRACTION = 0.5;

/** The dragged edge as a share of the window, within the width bounds. */
export function widthFraction(clientX: number, viewportWidth: number): number {
  const maxPx = viewportWidth * MAX_FRACTION;
  const px = Math.min(Math.max(clientX, MIN_WIDTH_PX), maxPx);
  return px / viewportWidth;
}

/**
 * A drag-to-resize width, applied at most once per animation frame. Until the
 * first drag it is `undefined` and the CSS default (`--sidebar-width`) scales
 * with the window; after it, the width is kept as a share of the window so it
 * still follows a resize.
 */
export function useResizableWidth(enabled: boolean) {
  const [fraction, setFraction] = useState<number | null>(null);
  const [isResizing, setIsResizing] = useState(false);
  const frame = useRef<number | null>(null);

  useEffect(() => {
    if (!enabled) setIsResizing(false);
  }, [enabled]);

  useEffect(() => {
    if (!isResizing) return;

    const onMouseMove = (event: MouseEvent) => {
      if (frame.current !== null) return;
      const next = widthFraction(event.clientX, window.innerWidth);
      frame.current = window.requestAnimationFrame(() => {
        frame.current = null;
        setFraction(next);
      });
    };
    const onMouseUp = () => setIsResizing(false);

    document.addEventListener("mousemove", onMouseMove);
    document.addEventListener("mouseup", onMouseUp);
    return () => {
      document.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("mouseup", onMouseUp);
      if (frame.current !== null) {
        window.cancelAnimationFrame(frame.current);
        frame.current = null;
      }
    };
  }, [isResizing]);

  const width =
    fraction === null
      ? undefined
      : `clamp(${MIN_WIDTH_PX}px, ${fraction * 100}vw, ${MAX_FRACTION * 100}vw)`;

  return { width, startResize: () => setIsResizing(true) };
}
