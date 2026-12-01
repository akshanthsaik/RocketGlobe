import { useEffect, useId, useMemo, useState } from "react";
import {
  EMPTY_LAUNCH_FILTERS,
  LAUNCH_FILTERS,
  countActiveFilters,
  getActiveLaunches,
  isFilterVisible,
} from "../../domain/launches/filters";
import { useAppStore } from "../../store";
import { Icon } from "../../ui/Icon";
import { SelectField } from "../../ui/SelectField";
import "./LaunchFilterBar.css";

interface LaunchFilterBarProps {
  /** Clears search and filters; the action is offered only when given. */
  onClear?: () => void;
}

/**
 * One select per registered launch filter that applies to the current stage,
 * folded behind a "Filters" disclosure that counts the ones set.
 */
export function LaunchFilterBar({ onClear }: LaunchFilterBarProps) {
  const launches = useAppStore((s) => s.launches);
  const padById = useAppStore((s) => s.padById);
  const agencies = useAppStore((s) => s.agencies);
  const rockets = useAppStore((s) => s.rockets);
  const stage = useAppStore((s) => s.launchStage);
  const filters = useAppStore((s) => s.filters);
  const setFilter = useAppStore((s) => s.setFilter);
  const [open, setOpen] = useState(false);
  const panelId = useId();

  // The stage's launches before any filter: what each option list is drawn from.
  const stageLaunches = useMemo(
    () =>
      getActiveLaunches({
        launches,
        padById,
        stage,
        searchQuery: "",
        filters: EMPTY_LAUNCH_FILTERS,
        timelineEnabled: false,
        timelineDate: null,
      }),
    [launches, padById, stage],
  );

  const visible = useMemo(
    () => LAUNCH_FILTERS.filter((def) => isFilterVisible(def, stage)),
    [stage],
  );

  const options = useMemo(() => {
    const context = { padById, agencies, rockets };
    return new Map(
      visible.map((def) => [def.key, def.options(stageLaunches, context)]),
    );
  }, [visible, stageLaunches, padById, agencies, rockets]);

  // A filter the user can no longer see must not keep narrowing the list.
  useEffect(() => {
    for (const def of LAUNCH_FILTERS) {
      if (!isFilterVisible(def, stage) && filters[def.key] != null) {
        setFilter(def.key, null);
      }
    }
  }, [stage, filters, setFilter]);

  const setCount = countActiveFilters("", filters, stage);

  return (
    <div className="filter-bar">
      <div className="filter-bar-head">
        <button
          type="button"
          className="filter-toggle"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((wasOpen) => !wasOpen)}
        >
          {setCount > 0 ? `Filters · ${setCount}` : "Filters"}
          <Icon name="forward" size={12} className="filter-toggle-caret" />
        </button>
        {onClear && (
          <button type="button" className="text-action" onClick={onClear}>
            Clear filters
          </button>
        )}
      </div>
      <div id={panelId} className="filter-grid" hidden={!open}>
        {visible.map((def) => {
          const value = filters[def.key];
          return (
            <SelectField
              key={def.key}
              label={def.label}
              anyLabel={def.anyLabel}
              value={value != null ? String(value) : ""}
              options={options.get(def.key) ?? []}
              onChange={(raw) => setFilter(def.key, def.parse(raw))}
            />
          );
        })}
      </div>
    </div>
  );
}
