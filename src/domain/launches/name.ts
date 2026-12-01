const SEPARATOR = " | ";

/** Splits LL2's "Vehicle | Mission" launch name; `vehicle` is null when it can't. */
export function splitLaunchName(name: string): {
  vehicle: string | null;
  mission: string;
} {
  const at = name.indexOf(SEPARATOR);
  if (at === -1) return { vehicle: null, mission: name.trim() };

  const vehicle = name.slice(0, at).trim();
  const mission = name.slice(at + SEPARATOR.length).trim();
  if (!vehicle || !mission) return { vehicle: null, mission: name.trim() };
  return { vehicle, mission };
}
