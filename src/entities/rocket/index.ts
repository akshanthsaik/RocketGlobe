import type { EntityModule } from "../registry";
import { RocketDetailView } from "./RocketDetailView";
import { RocketList } from "./RocketList";

export const rocketModule: EntityModule<"rocket"> = {
  kind: "rocket",
  mode: "rockets",
  navLabel: "Rockets",
  rootLabel: "Rockets",
  statLabel: "Rocket types",
  title: (rocket) => rocket.full_name || rocket.name,
  ListView: RocketList,
  DetailView: RocketDetailView,
};
