import type { Launch } from "../../api/types";
import {
  getLaunchChip,
  type LaunchChipVariant,
} from "../../domain/launches/chip";
import { StatusMark, type StatusTone } from "../../ui/StatusMark";

const TONES: Record<LaunchChipVariant, StatusTone> = {
  go: "accent",
  flew: "solid",
  qualified: "alert",
  lost: "alert",
  pending: "outline",
  hold: "outline",
  unknown: "muted",
};

interface StatusChipProps {
  launch: Pick<Launch, "status" | "status_abbrev">;
  large?: boolean;
}

export function StatusChip({ launch, large = false }: StatusChipProps) {
  const chip = getLaunchChip(launch);
  return (
    <StatusMark
      tone={TONES[chip.variant]}
      label={chip.label}
      title={chip.raw ?? undefined}
      large={large}
    />
  );
}
