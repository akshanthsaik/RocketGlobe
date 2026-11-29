import type { EntityModule } from "../registry";
import { LaunchDetailView } from "./LaunchDetailView";
import { LaunchList } from "./LaunchList";

export const launchModule: EntityModule<"launch"> = {
  kind: "launch",
  mode: "launches",
  navLabel: "Launches",
  rootLabel: "Launch",
  statLabel: "Launches",
  title: (launch) => launch.name,
  ListView: LaunchList,
  DetailView: LaunchDetailView,
};
