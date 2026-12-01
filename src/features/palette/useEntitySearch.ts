import { useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import { useAppStore } from "../../store";
import { buildEntitySearch, type EntitySearch } from "./results";

/** The palette's entity indexes, rebuilt only when the data changes. */
export function useEntitySearch(): EntitySearch {
  const data = useAppStore(
    useShallow((s) => ({
      launches: s.launches,
      pads: s.pads,
      rockets: s.rockets,
      agencies: s.agencies,
      padById: s.padById,
      rocketById: s.rocketById,
      agencyById: s.agencyById,
    })),
  );

  return useMemo(
    () =>
      buildEntitySearch(
        {
          launch: data.launches,
          pad: data.pads,
          rocket: data.rockets,
          agency: data.agencies,
        },
        {
          padById: data.padById,
          rocketById: data.rocketById,
          agencyById: data.agencyById,
          nowMs: Date.now(),
        },
      ),
    [data],
  );
}
