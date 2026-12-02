import type { Rocket } from "../../api/types";
import {
  EntityListView,
  type EntityListConfig,
} from "../../features/sidebar/EntityListView";
import { StatusMark } from "../../ui/StatusMark";

const ROCKET_LIST: EntityListConfig<Rocket> = {
  kind: "rocket",
  select: (s) => s.rockets,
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
  row: (rocket) => ({
    name: rocket.full_name || rocket.name,
    badge: (
      <StatusMark
        tone={rocket.is_active ? "solid" : "outline"}
        label={rocket.is_active ? "Active" : "Retired"}
      />
    ),
    sub: rocket.family,
  }),
};

export const RocketList = () => <EntityListView config={ROCKET_LIST} />;
