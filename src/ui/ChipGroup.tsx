import "./ChipGroup.css";

export interface Choice<T extends string> {
  value: T;
  label: string;
}

interface ChipGroupProps<T extends string> {
  choices: readonly Choice<T>[];
  value: T;
  onChange: (value: T) => void;
}

export function ChipGroup<T extends string>({
  choices,
  value,
  onChange,
}: ChipGroupProps<T>) {
  return (
    <div className="filter-chips">
      {choices.map((choice) => (
        <button
          key={choice.value}
          className={`filter-chip ${value === choice.value ? "active" : ""}`}
          type="button"
          onClick={() => onChange(choice.value)}
        >
          {choice.label}
        </button>
      ))}
    </div>
  );
}
