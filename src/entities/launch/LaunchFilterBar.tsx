import { useEffect, useMemo } from "react";
import {
  EMPTY_LAUNCH_FILTERS,
  LAUNCH_FILTERS,
  getActiveLaunches,
  isFilterVisible,
} from "../../domain/launches/filters";
import { useAppStore } from "../../store";
import { SelectField } from "../../ui/SelectField";
import "./LaunchFilterBar.css";

/** One select per registered launch filter that applies to the current stage. */
export function LaunchFilterBar() {
  const launches = useAppStore((s) => s.launches);
  const padById = useAppStore((s) => s.padById);
  const agencies = useAppStore((s) => s.agencies);
  const rockets = useAppStore((s) => s.rockets);
  const stage = useAppStore((s) => s.launchStage);
  const filters = useAppStore((s) => s.filters);
  const setFilter = useAppStore((s) => s.setFilter);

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

  return (
    <div className="filter-grid">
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
  );
}
