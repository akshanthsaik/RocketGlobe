import type { Pad } from "../../api/types";
import {
  EntityListView,
  type EntityListConfig,
} from "../../features/sidebar/EntityListView";

const PAD_LIST: EntityListConfig<Pad> = {
  kind: "pad",
  select: (s) => s.pads,
  noun: "pads",
  placeholder: "Search pads by name",
  searchText: (pad) => [pad.name],
  sortChoices: [
    { value: "launches", label: "By activity" },
    { value: "name", label: "By name" },
  ],
  row: (pad) => ({ name: pad.name, sub: pad.country_code }),
};

export const PadList = () => <EntityListView config={PAD_LIST} />;
