import type { Choice } from "./ChipGroup";
import "./SortButtons.css";

interface SortButtonsProps<T extends string> {
  choices: readonly Choice<T>[];
  value: T;
  onChange: (value: T) => void;
}

export function SortButtons<T extends string>({
  choices,
  value,
  onChange,
}: SortButtonsProps<T>) {
  return (
    <div>
      <span className="sort-label">Order</span>
      <div className="sort-buttons">
        {choices.map((choice) => (
          <button
            key={choice.value}
            className={`sort-btn ${value === choice.value ? "active" : ""}`}
            type="button"
            onClick={() => onChange(choice.value)}
          >
            {choice.label}
          </button>
        ))}
      </div>
    </div>
  );
}
