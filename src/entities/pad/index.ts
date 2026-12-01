import type { EntityModule } from "../registry";
import { countryName, countryTerms } from "../searchTerms";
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
  search: {
    label: "Pad",
    // Busier pads first among equal matches.
    document: (pad) => ({
      title: pad.name,
      subtitle: countryName(pad.country_code) ?? undefined,
      terms: countryTerms(pad.country_code),
      rank: pad.total_launch_count,
    }),
  },
};
