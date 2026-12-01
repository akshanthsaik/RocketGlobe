import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import { Icon } from "../../ui/Icon";
import { useSyncContext } from "../sync/syncContext";
import { openEntity } from "./openEntity";
import {
  buildCommandGroup,
  buildEntityGroups,
  type EntitySearch,
  type PaletteItem,
} from "./results";
import "./CommandPalette.css";

interface CommandPaletteProps {
  search: EntitySearch;
  onClose: () => void;
}

/** Search every entity and run commands, from one input. */
export function CommandPalette({ search, onClose }: CommandPaletteProps) {
  const sync = useSyncContext();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [openedAtMs] = useState(() => Date.now());
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const optionId = (index: number) => `${listId}-option-${index}`;

  const entityGroups = useMemo(
    () => buildEntityGroups(query, search, openedAtMs),
    [query, search, openedAtMs],
  );
  const commandGroup = buildCommandGroup(query, sync);
  const groups = commandGroup ? [commandGroup, ...entityGroups] : entityGroups;
  const items = groups.flatMap((group) => group.items);
  const activeIndex = Math.min(active, items.length - 1);

  useEffect(() => {
    const opener =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    inputRef.current?.focus();
    return () => opener?.focus();
  }, []);

  useEffect(() => {
    listRef.current
      ?.querySelector(`[data-index="${activeIndex}"]`)
      ?.scrollIntoView?.({ block: "nearest" });
  }, [activeIndex]);

  const choose = (item: PaletteItem | undefined) => {
    if (!item) return;
    if (item.type === "command") {
      if (item.unavailable) return;
      item.command.run(sync);
    } else {
      openEntity(item.kind, item.id);
    }
    onClose();
  };

  const move = (step: number) => {
    if (items.length === 0) return;
    setActive((activeIndex + step + items.length) % items.length);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const keys: Record<string, () => void> = {
      ArrowDown: () => move(1),
      ArrowUp: () => move(-1),
      Enter: () => choose(items[activeIndex]),
      Escape: onClose,
      // The input is the only stop, so Tab keeps focus where it is.
      Tab: () => inputRef.current?.focus(),
    };
    const handler = keys[event.key];
    if (!handler) return;
    event.preventDefault();
    handler();
  };

  // Clicks inside keep focus in the input, so the keys above keep working.
  const keepFocus = (event: MouseEvent) => {
    if (event.target !== inputRef.current) event.preventDefault();
  };

  return (
    <div
      className="palette-scrim"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="palette"
        role="dialog"
        aria-modal="true"
        aria-label="Search and commands"
        onKeyDown={onKeyDown}
        onMouseDown={keepFocus}
      >
        <div className="palette-input-row">
          <Icon name="search" size={18} aria-hidden="true" />
          <input
            ref={inputRef}
            className="palette-input"
            role="combobox"
            aria-label="Search launches, pads, rockets, agencies and commands"
            aria-expanded={items.length > 0}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={
              items.length > 0 ? optionId(activeIndex) : undefined
            }
            placeholder="Search launches, pads, rockets, agencies"
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
          />
          <kbd className="palette-key">Esc</kbd>
        </div>

        <div
          ref={listRef}
          id={listId}
          className="palette-results"
          role="listbox"
          aria-label="Results"
        >
          {groups.map((group) => (
            <div
              key={group.key}
              role="group"
              aria-labelledby={`${listId}-${group.key}`}
            >
              <div
                id={`${listId}-${group.key}`}
                className="palette-group-heading"
              >
                {group.heading}
              </div>
              {group.items.map((item) => {
                const index = items.indexOf(item);
                return (
                  <div
                    key={item.key}
                    id={optionId(index)}
                    data-index={index}
                    className={`palette-option${index === activeIndex ? " active" : ""}`}
                    role="option"
                    aria-selected={index === activeIndex}
                    aria-disabled={
                      item.type === "command" && !!item.unavailable
                    }
                    onMouseMove={() => setActive(index)}
                    onClick={() => choose(item)}
                  >
                    <span className="palette-option-text">
                      <span className="palette-option-title">{item.title}</span>
                      {item.subtitle && (
                        <span className="palette-option-subtitle">
                          {item.subtitle}
                        </span>
                      )}
                    </span>
                    <span className="palette-option-kind">
                      {item.kindLabel}
                    </span>
                  </div>
                );
              })}
            </div>
          ))}
        </div>

        {items.length === 0 && (
          <p className="palette-empty">Nothing matches "{query.trim()}".</p>
        )}
      </div>
    </div>
  );
}
