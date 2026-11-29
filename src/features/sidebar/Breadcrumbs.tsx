import { entityTitle, moduleFor } from "../../entities/registry";
import type { Selection, View } from "../../entities/kinds";
import { useAppStore } from "../../store";

function labelFor(view: View, selection: Selection): string {
  if (view.type === "launch-list") return "Launches";
  const selected = selection[view.kind];
  return (
    (view.data && entityTitle(view.kind, view.data)) ||
    (selected && entityTitle(view.kind, selected)) ||
    moduleFor(view.kind).rootLabel
  );
}

export function Breadcrumbs() {
  const stack = useAppStore((s) => s.sidebarViewStack);
  const selection = useAppStore((s) => s.selection);
  const popSidebarView = useAppStore((s) => s.popSidebarView);

  const goTo = (index: number) => {
    for (let step = stack.length - 1; step > index; step -= 1) popSidebarView();
  };

  return (
    <div className="sidebar-breadcrumbs" aria-label="Sidebar breadcrumbs">
      {stack.map((view, index) => {
        const label = labelFor(view, selection);
        const isCurrent = index === stack.length - 1;
        return (
          <div className="breadcrumb-item" key={`${label}-${index}`}>
            <button
              className={`breadcrumb-btn ${isCurrent ? "current" : ""}`}
              onClick={() => goTo(index)}
              disabled={isCurrent}
              title={label}
              type="button"
            >
              {label}
            </button>
            {!isCurrent && <span className="breadcrumb-separator">/</span>}
          </div>
        );
      })}
    </div>
  );
}
