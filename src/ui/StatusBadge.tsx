import "./StatusBadge.css";

export function StatusBadge({
  active,
  label,
}: {
  active: boolean;
  label: string;
}) {
  return (
    <span className={`status-badge ${active ? "active" : "retired"}`}>
      {label}
    </span>
  );
}
