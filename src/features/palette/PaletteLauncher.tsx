import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useShallow } from "zustand/react/shallow";
import { useAppStore } from "../../store";
import { Icon } from "../../ui/Icon";
import { CommandPalette } from "./CommandPalette";
import { buildEntitySearch } from "./results";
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

/**
 * Only a rendered modal counts: Cesium keeps its hidden credits lightbox in
 * the page with aria-modal="true" at all times. A display:none element has no
 * client rects; a fixed-position one that is showing does.
 */
function isOtherModalOpen(): boolean {
  return [...document.querySelectorAll('[aria-modal="true"]')].some(
    (el) => !el.classList.contains("palette") && el.getClientRects().length > 0,
  );
}

/** The header's search button and the Ctrl+K / ⌘K shortcut, both opening the palette. */
export function PaletteLauncher() {
  const [isOpen, setIsOpen] = useState(false);
  const data = useAppStore(
    useShallow((s) => ({
      launch: s.launches,
      pad: s.pads,
      rocket: s.rockets,
      agency: s.agencies,
      padById: s.padById,
      rocketById: s.rocketById,
      agencyById: s.agencyById,
    })),
  );
  // Indexed here, not in the palette, so opening it never waits on indexing.
  const search = useMemo(
    () => buildEntitySearch(data, { ...data, nowMs: Date.now() }),
    [data],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isPaletteHotkey(event)) return;
      // Another open modal (the update prompt) owns the keyboard; opening under
      // it would put an invisible palette in charge of focus and Escape.
      if (isOtherModalOpen()) return;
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
          <CommandPalette search={search} onClose={() => setIsOpen(false)} />,
          document.body,
        )}
    </>
  );
}
