import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../../ui/Icon";
import { CommandPalette } from "./CommandPalette";
import { useEntitySearch } from "./useEntitySearch";
import "./PaletteLauncher.css";

const IS_MAC = /Mac|iPhone|iPad/.test(navigator.userAgent);
const SHORTCUT = IS_MAC
  ? { hint: "⌘K", aria: "Meta+K" }
  : { hint: "Ctrl K", aria: "Control+K" };

function isPaletteHotkey(event: KeyboardEvent): boolean {
  const modifier = IS_MAC
    ? event.metaKey && !event.ctrlKey
    : event.ctrlKey && !event.metaKey;
  return (
    modifier &&
    !event.altKey &&
    !event.shiftKey &&
    event.key.toLowerCase() === "k"
  );
}

/** The header's search button and the Ctrl+K / ⌘K shortcut, both opening the palette. */
export function PaletteLauncher() {
  const [isOpen, setIsOpen] = useState(false);
  // Built here, not in the palette, so opening it never waits on indexing.
  const search = useEntitySearch();
  const close = useCallback(() => setIsOpen(false), []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isPaletteHotkey(event)) return;
      // Another modal (the update prompt) owns the keyboard; opening under it
      // would put an invisible palette in charge of focus and Escape.
      if (document.querySelector('[aria-modal="true"]:not(.palette)')) return;
      event.preventDefault();
      setIsOpen((open) => !open);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <>
      <button
        type="button"
        className="search-btn"
        onClick={() => setIsOpen(true)}
        aria-label="Search"
        title={`Search (${SHORTCUT.hint})`}
        aria-haspopup="dialog"
        aria-keyshortcuts={SHORTCUT.aria}
      >
        <Icon name="search" size={16} weight="bold" aria-hidden="true" />
      </button>

      {/* Portalled out of the header, whose stacking context and overflow
          would otherwise cap the dialog. */}
      {isOpen &&
        createPortal(
          <CommandPalette search={search} onClose={close} />,
          document.body,
        )}
    </>
  );
}
