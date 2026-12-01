import type { Rocket } from "../../api/types";
import type { EntityModule } from "../registry";
import { compact } from "../searchTerms";
import { RocketDetailView } from "./RocketDetailView";
import { RocketList } from "./RocketList";

const rocketTitle = (rocket: Rocket) => rocket.full_name || rocket.name;

export const rocketModule: EntityModule<"rocket"> = {
  kind: "rocket",
  mode: "rockets",
  navLabel: "Rockets",
  rootLabel: "Rockets",
  statLabel: "Rocket types",
  title: rocketTitle,
  ListView: RocketList,
  DetailView: RocketDetailView,
  search: {
    label: "Rocket",
    document: (rocket) => ({
      title: rocketTitle(rocket),
      subtitle: compact([rocket.family, rocket.variant]).join(" · "),
      terms: compact([rocket.name, rocket.family, rocket.variant]),
      rank: rocket.is_active ? 1 : 0,
    }),
  },
};
