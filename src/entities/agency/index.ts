import type { EntityModule } from "../registry";
import { AgencyDetailView } from "./AgencyDetailView";
import { AgencyList } from "./AgencyList";

export const agencyModule: EntityModule<"agency"> = {
  kind: "agency",
  mode: "agencies",
  navLabel: "Agencies",
  rootLabel: "Agencies",
  statLabel: "Space agencies",
  title: (agency) => agency.name,
  ListView: AgencyList,
  DetailView: AgencyDetailView,
};
