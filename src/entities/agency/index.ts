import type { EntityModule } from "../registry";
import { compact, countryName, countryTerms } from "../searchTerms";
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
  search: {
    label: "Agency",
    document: (agency) => ({
      title: agency.name,
      subtitle: compact([agency.abbrev, countryName(agency.country_code)]).join(
        " · ",
      ),
      terms: compact([agency.abbrev, ...countryTerms(agency.country_code)]),
      rank: agency.is_active ? 1 : 0,
    }),
  },
};
