import type { Agency, Launch, Pad, Rocket } from "../api/types";
import { useAppStore, type AppState } from "../store";

const initialState = useAppStore.getState();

/** Back to a freshly created store, stopping any playback timer first. */
export function resetStore() {
  useAppStore.getState().pauseTimeline();
  useAppStore.setState(initialState, true);
}

interface Seed extends Partial<AppState> {
  launches?: Launch[];
  pads?: Pad[];
  agencies?: Agency[];
  rockets?: Rocket[];
}

/** Loads data the way fetchAllData would, keeping the id indexes consistent. */
export function seedStore({
  launches = [],
  pads = [],
  agencies = [],
  rockets = [],
  ...rest
}: Seed = {}) {
  useAppStore.setState({
    launches,
    pads,
    agencies,
    rockets,
    padById: new Map(pads.map((pad) => [pad.id, pad])),
    agencyById: new Map(agencies.map((agency) => [agency.id, agency])),
    rocketById: new Map(rockets.map((rocket) => [rocket.id, rocket])),
    ...rest,
  });
}

export const store = () => useAppStore.getState();
