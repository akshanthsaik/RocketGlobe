import "./SearchField.css";

interface SearchFieldProps {
  value: string;
  onChange: (value: string) => void;
  /** Doubles as the accessible name: "Search pads by name" reads well as one. */
  placeholder: string;
}

/** Icon and input share one bordered field, so the pair reads as one control. */
export function SearchField({
  value,
  onChange,
  placeholder,
}: SearchFieldProps) {
  return (
    <div className="search-field">
      <svg
        className="search-field-icon"
        width="15"
        height="15"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        aria-hidden="true"
      >
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
      </svg>
      <input
        type="text"
        className="search-input"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
      />
    </div>
  );
}
