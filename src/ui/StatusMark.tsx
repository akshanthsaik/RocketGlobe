import "./StatusMark.css";

/**
 * How loud a status is, carried by the square before the word. `accent` is
 * for go and in-flight only; `alert` marks something that went wrong.
 */
export type StatusTone = "accent" | "solid" | "outline" | "alert" | "muted";

interface StatusMarkProps {
  tone: StatusTone;
  label: string;
  title?: string;
  large?: boolean;
}

export function StatusMark({
  tone,
  label,
  title,
  large = false,
}: StatusMarkProps) {
  return (
    <span
      className={`status-mark tone-${tone}${large ? " large" : ""}`}
      title={title}
    >
      {label}
    </span>
  );
}
