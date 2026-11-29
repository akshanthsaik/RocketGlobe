import { Icon } from "./Icon";
import "./ThreadLink.css";

interface ThreadLinkProps {
  mono: string;
  kind: string;
  title: string;
  meta?: string;
  onClick: () => void;
}

/** A link from one entity's detail view to a related entity. */
export function ThreadLink({
  mono,
  kind,
  title,
  meta,
  onClick,
}: ThreadLinkProps) {
  return (
    <button type="button" className="thread-card" onClick={onClick}>
      <span className="thread-mono">{mono}</span>
      <span className="thread-body">
        <span className="thread-kind">{kind}</span>
        <span className="thread-title">{title}</span>
        {meta && <span className="thread-meta">{meta}</span>}
      </span>
      <Icon name="forward" size={16} className="thread-arrow" />
    </button>
  );
}
