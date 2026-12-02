import { useEffect, useRef, useState } from "react";

const SEARCH_DEBOUNCE_MS = 200;

/**
 * A search box that updates instantly while committing to `commit` (usually
 * a store setter) only after typing pauses.
 */
export function useDebouncedSearch(
  committed: string,
  commit: (query: string) => void,
) {
  const [input, setInput] = useState(committed);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  const onChange = (value: string) => {
    setInput(value);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => commit(value), SEARCH_DEBOUNCE_MS);
  };

  /** Empty the box and drop any pending commit. */
  const reset = () => {
    setInput("");
    clearTimeout(timer.current);
  };

  return { input, onChange, reset };
}
