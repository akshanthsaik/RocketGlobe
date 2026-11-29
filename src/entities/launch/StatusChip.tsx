import type { Launch } from "../../api/types";
import { getLaunchChip } from "../../domain/launches/chip";
import "./StatusChip.css";

interface StatusChipProps {
  launch: Pick<Launch, "status" | "status_abbrev">;
  large?: boolean;
}

export function StatusChip({ launch, large = false }: StatusChipProps) {
  const chip = getLaunchChip(launch);
  return (
    <span
      className={`status-chip${large ? " large" : ""} chip-${chip.variant}`}
      title={chip.raw ?? undefined}
    >
      {chip.label}
    </span>
  );
}
