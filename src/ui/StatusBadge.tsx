import { StatusMark } from "./StatusMark";

export function StatusBadge({
  active,
  label,
}: {
  active: boolean;
  label: string;
}) {
  return <StatusMark tone={active ? "solid" : "outline"} label={label} />;
}
