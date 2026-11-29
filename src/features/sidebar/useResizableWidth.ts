import { useEffect, useRef, useState } from "react";

const MIN_WIDTH = 320;
const MAX_WIDTH = 600;
const DEFAULT_WIDTH = 420;

/** A drag-to-resize width, applied at most once per animation frame. */
export function useResizableWidth(enabled: boolean) {
  const [width, setWidth] = useState(DEFAULT_WIDTH);
  const [isResizing, setIsResizing] = useState(false);
  const frame = useRef<number | null>(null);

  useEffect(() => {
    if (!enabled) setIsResizing(false);
  }, [enabled]);

  useEffect(() => {
    if (!isResizing) return;

    const onMouseMove = (event: MouseEvent) => {
      if (frame.current !== null) return;
      const next = event.clientX;
      frame.current = window.requestAnimationFrame(() => {
        frame.current = null;
        if (next >= MIN_WIDTH && next <= MAX_WIDTH) setWidth(next);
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

  return { width, startResize: () => setIsResizing(true) };
}
