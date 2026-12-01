import "./ChipGroup.css";

export interface Choice<T extends string> {
  value: T;
  label: string;
}

interface ChipGroupProps<T extends string> {
  choices: readonly Choice<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Accessible name for the group, e.g. "Sort order". */
  label: string;
  /** Split the full width into equal segments, like the launch stage tabs. */
  fill?: boolean;
}

/** The segmented control: one choice of a few, pressed in place. */
export function ChipGroup<T extends string>({
  choices,
  value,
  onChange,
  label,
  fill = false,
}: ChipGroupProps<T>) {
  return (
    <div
      className={`filter-chips ${fill ? "filter-chips-fill" : ""}`}
      role="group"
      aria-label={label}
    >
      {choices.map((choice) => (
        <button
          key={choice.value}
          className={`filter-chip ${value === choice.value ? "active" : ""}`}
          type="button"
          aria-pressed={value === choice.value}
          onClick={() => onChange(choice.value)}
        >
          {choice.label}
        </button>
      ))}
    </div>
  );
}
