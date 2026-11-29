import type { EntityByKind, EntityKind } from "../../entities/kinds";
import { moduleFor } from "../../entities/registry";
import { useAppStore } from "../../store";

function Detail<K extends EntityKind>({
  kind,
  item,
}: {
  kind: K;
  item: EntityByKind[K];
}) {
  const { DetailView } = moduleFor(kind);
  return <DetailView item={item} />;
}

/**
 * The top of the view stack. A detail slot renders the current selection of
 * its kind, falling back to that kind's list while nothing is selected.
 */
export function SidebarContent() {
  const view = useAppStore(
    (s) => s.sidebarViewStack[s.sidebarViewStack.length - 1],
  );
  const selection = useAppStore((s) => s.selection);

  if (view.type === "launch-list") {
    const { ListView } = moduleFor("launch");
    return <ListView />;
  }

  const item = selection[view.kind];
  if (item) return <Detail kind={view.kind} item={item} />;

  const { ListView } = moduleFor(view.kind);
  return <ListView />;
}
