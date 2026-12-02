import { useMemo } from "react";
import {
  formatCountdown,
  formatDateParts,
  formatDateShort,
} from "../../../domain/format";
import { isDateFixed } from "../../../domain/launches/chip";
import { splitLaunchName } from "../../../domain/launches/name";
import { getNextLaunch, isTimeConfirmed } from "../../../domain/launches/next";
import { useNow } from "../../../hooks/useNow";
import { useAppStore } from "../../../store";
import { StatusMark } from "../../../ui/StatusMark";
import "./NextLaunch.css";

/** One component re-rendering once a second is cheap, and keeps the seconds honest. */
const TICK_MS = 1000;

/** The launch to watch next, counting down over the globe. */
export function NextLaunch() {
  const launches = useAppStore((s) => s.launches);
  const setGlobeMode = useAppStore((s) => s.setGlobeMode);
  const selectLaunch = useAppStore((s) => s.selectLaunch);

  const nowMs = useNow(TICK_MS);
  const launch = useMemo(
    () => getNextLaunch(launches, nowMs),
    [launches, nowMs],
  );
  if (!launch?.net) return null;

  const { vehicle, mission } = splitLaunchName(launch.name);
  const confirmed = isTimeConfirmed(launch);
  const inFlight = launch.status_abbrev === "In Flight";
  const label = inFlight ? "In flight" : "Next launch";
  // TBD/TBC: LL2 has fixed only the month, so the day would be invented.
  const parts = formatDateParts(launch.net);
  const net =
    isDateFixed(launch) || !parts
      ? formatDateShort(launch.net)
      : `${parts.month} ${parts.year}`;

  // Selecting the launch is what flies the camera to its pad.
  const open = () => {
    setGlobeMode("launches");
    selectLaunch(launch);
  };

  return (
    <button type="button" className="next-launch" onClick={open}>
      {confirmed ? (
        <StatusMark tone="accent" label={label} />
      ) : (
        <span className="next-launch-label">{label}</span>
      )}
      {inFlight ? null : confirmed ? (
        <span className="next-launch-countdown">
          {formatCountdown(launch.net, nowMs)}
        </span>
      ) : (
        <span className="next-launch-net">NET {net}</span>
      )}
      <span className="next-launch-name">
        {vehicle ? `${vehicle} · ${mission}` : mission}
      </span>
    </button>
  );
}
