import { useState } from "react";
import { useDebouncedCallback } from "./useDebouncedCallback";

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
  const debouncedCommit = useDebouncedCallback(commit, SEARCH_DEBOUNCE_MS);

  const onChange = (value: string) => {
    setInput(value);
    debouncedCommit(value);
  };

  /** Empty the box and drop any pending commit. */
  const reset = () => {
    setInput("");
    debouncedCommit.cancel();
  };

  return { input, onChange, reset };
}
