import type { Rocket } from "../../api/types";
import {
  EntityListView,
  type EntityListConfig,
} from "../../features/sidebar/EntityListView";
import { EntityRow } from "../../features/sidebar/EntityRow";
import { StatusBadge } from "../../ui/StatusBadge";

const ROCKET_LIST: EntityListConfig<Rocket> = {
  kind: "rocket",
  select: (s) => s.rockets,
  countKey: "rocket_id",
  noun: "rockets",
  placeholder: "Search rockets by name or family",
  searchText: (rocket) => [rocket.name, rocket.full_name],
  chips: {
    choices: [
      { value: "all", label: "All" },
      { value: "active", label: "Active" },
      { value: "retired", label: "Retired" },
    ],
    matches: (rocket, chip) =>
      chip === "all" ||
      (chip === "active" ? rocket.is_active : !rocket.is_active),
  },
  sortChoices: [
    { value: "launches", label: "By launches" },
    { value: "name", label: "By name" },
  ],
  renderRow: ({ item: rocket, launchCount }, open) => (
    <EntityRow
      name={rocket.full_name || rocket.name}
      badge={
        <StatusBadge
          active={rocket.is_active}
          label={rocket.is_active ? "Active" : "Retired"}
        />
      }
      sub={rocket.family}
      launchCount={launchCount}
      onOpen={open}
    />
  ),
  empty: {
    title: "No rockets match that",
    text: "The whole database is already on this machine; this is a filter result, not a loading state.",
  },
};

export const RocketList = () => <EntityListView config={ROCKET_LIST} />;
