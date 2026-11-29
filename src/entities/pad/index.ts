import type { EntityModule } from "../registry";
import { PadDetailView } from "./PadDetailView";
import { PadList } from "./PadList";

export const padModule: EntityModule<"pad"> = {
  kind: "pad",
  mode: "pads",
  navLabel: "Pads",
  rootLabel: "Pads",
  statLabel: "Launch pads",
  title: (pad) => pad.name,
  ListView: PadList,
  DetailView: PadDetailView,
};
