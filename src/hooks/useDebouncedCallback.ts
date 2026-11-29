import { useEffect, useMemo, useRef } from "react";

interface DebouncedFunction<Args extends unknown[]> {
  (...args: Args): void;
  cancel: () => void;
}

/** A stable debounced wrapper that always calls the latest `callback`. */
export function useDebouncedCallback<Args extends unknown[]>(
  callback: (...args: Args) => void,
  wait: number,
): DebouncedFunction<Args> {
  const callbackRef = useRef(callback);
  callbackRef.current = callback;

  const debounced = useMemo(() => {
    let timeout: ReturnType<typeof setTimeout> | null = null;

    const run = (...args: Args) => {
      if (timeout) clearTimeout(timeout);
      timeout = setTimeout(() => {
        timeout = null;
        callbackRef.current(...args);
      }, wait);
    };
    run.cancel = () => {
      if (timeout) clearTimeout(timeout);
      timeout = null;
    };
    return run;
  }, [wait]);

  useEffect(() => () => debounced.cancel(), [debounced]);

  return debounced;
}
