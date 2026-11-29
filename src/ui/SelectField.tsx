import type { FilterOption } from "../domain/launches/filters";
import "./SelectField.css";

interface SelectFieldProps {
  label: string;
  /** Label of the empty option, which clears the field. */
  anyLabel: string;
  value: string;
  options: FilterOption[];
  onChange: (raw: string) => void;
}

/** A labelled select that is visibly armed while it holds a value. */
export function SelectField({
  label,
  anyLabel,
  value,
  options,
  onChange,
}: SelectFieldProps) {
  return (
    <label className="filter-field">
      <span className="filter-field-label">{label}</span>
      <select
        className={`filter-select ${value ? "set" : ""}`}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">{anyLabel}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
