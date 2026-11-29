import {
  EntityListView,
  type EntityListConfig,
} from "../../features/sidebar/EntityListView";
import { EntityRow } from "../../features/sidebar/EntityRow";
import type { Pad } from "../../api/types";

const PAD_LIST: EntityListConfig<Pad> = {
  kind: "pad",
  select: (s) => s.pads,
  countKey: "pad_id",
  noun: "pads",
  placeholder: "Search pads by name",
  searchText: (pad) => [pad.name],
  sortChoices: [
    { value: "launches", label: "By activity" },
    { value: "name", label: "By name" },
  ],
  renderRow: ({ item: pad, launchCount }, open) => (
    <EntityRow
      name={pad.name}
      sub={pad.country_code}
      launchCount={launchCount}
      onOpen={open}
    />
  ),
  empty: {
    title: "No pads match that",
    text: "The whole database is already on this machine; this is a search result, not a loading state.",
  },
};

export const PadList = () => <EntityListView config={PAD_LIST} />;
