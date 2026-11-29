import "./EmptyState.css";

interface EmptyStateProps {
  title: string;
  text: string;
  /** `section` sits under a rule inside a detail view rather than filling a list. */
  placement?: "list" | "section";
}

export function EmptyState({
  title,
  text,
  placement = "list",
}: EmptyStateProps) {
  return (
    <div
      className={`empty-state${placement === "section" ? " in-section" : ""}`}
    >
      <div className="empty-state-rule" />
      <div className="empty-state-title">{title}</div>
      <div className="empty-state-text">{text}</div>
    </div>
  );
}
