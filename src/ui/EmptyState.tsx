import "./EmptyState.css";

interface EmptyStateProps {
  /** What happened, as a sentence. */
  title: string;
  text?: string;
  /** The way out, when there is one (e.g. "Clear search"). */
  action?: { label: string; onClick: () => void };
  /** `section` sits under a rule inside a detail view rather than filling a list. */
  placement?: "list" | "section";
}

export function EmptyState({
  title,
  text,
  action,
  placement = "list",
}: EmptyStateProps) {
  return (
    <div
      className={`empty-state${placement === "section" ? " in-section" : ""}`}
    >
      <p className="empty-state-title">{title}</p>
      {text && <p className="empty-state-text">{text}</p>}
      {action && (
        <button type="button" className="text-action" onClick={action.onClick}>
          {action.label}
        </button>
      )}
    </div>
  );
}
