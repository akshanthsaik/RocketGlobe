import type { Agency } from "../../api/types";
import { getCountryLabel } from "../../domain/geo/countries";
import {
  EntityListView,
  type EntityListConfig,
} from "../../features/sidebar/EntityListView";
import { EntityRow } from "../../features/sidebar/EntityRow";

const typeIncludes = (agency: Agency, ...words: string[]) =>
  words.some((word) => agency.type?.toLowerCase().includes(word));

const AGENCY_LIST: EntityListConfig<Agency> = {
  kind: "agency",
  select: (s) => s.agencies,
  countKey: "agency_id",
  noun: "agencies",
  placeholder: "Search agencies by name",
  searchText: (agency) => [agency.name, agency.abbrev],
  chips: {
    choices: [
      { value: "all", label: "All" },
      { value: "government", label: "Government" },
      { value: "commercial", label: "Commercial" },
    ],
    matches: (agency, chip) => {
      if (chip === "government")
        return typeIncludes(agency, "government", "state");
      if (chip === "commercial")
        return typeIncludes(agency, "commercial", "private");
      return true;
    },
  },
  sortChoices: [
    { value: "launches", label: "By launches" },
    { value: "name", label: "By name" },
  ],
  renderRow: ({ item: agency, launchCount }, open) => (
    <EntityRow
      name={agency.name}
      media={
        agency.logo_url ? (
          <img src={agency.logo_url} alt={agency.name} />
        ) : (
          <div className="entity-row-monogram">
            {agency.abbrev?.substring(0, 2) || agency.name.substring(0, 2)}
          </div>
        )
      }
      badge={
        agency.country_code ? (
          <span className="entity-row-tag">
            {getCountryLabel(agency.country_code)}
          </span>
        ) : null
      }
      sub={agency.abbrev}
      launchCount={launchCount}
      onOpen={open}
    />
  ),
  empty: {
    title: "No agencies match that",
    text: "The whole database is already on this machine; this is a filter result, not a loading state.",
  },
};

export const AgencyList = () => <EntityListView config={AGENCY_LIST} />;
