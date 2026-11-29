import { getLaunchChip } from "../../domain/launches/chip";
import "./StatusChip.css";

export function StatusChip({
  status,
  large = false,
}: {
  status?: string | null;
  large?: boolean;
}) {
  const chip = getLaunchChip(status);
  return (
    <span
      className={`status-chip${large ? " large" : ""} chip-${chip.variant}`}
      title={chip.raw ?? undefined}
    >
      {chip.label}
    </span>
  );
}
