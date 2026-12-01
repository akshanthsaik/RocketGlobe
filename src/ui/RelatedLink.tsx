import { Icon } from "./Icon";
import "./RelatedLink.css";

interface RelatedLinkProps {
  kind: string;
  title: string;
  meta?: string;
  onClick: () => void;
}

/** A row from one entity's detail view to a related entity. */
export function RelatedLink({ kind, title, meta, onClick }: RelatedLinkProps) {
  return (
    <button type="button" className="related-row" onClick={onClick}>
      <span className="related-row-body">
        <span className="related-row-title">{title}</span>
        <span className="related-row-sub">
          {meta ? `${kind} · ${meta}` : kind}
        </span>
      </span>
      <Icon name="forward" size={16} className="related-row-arrow" />
    </button>
  );
}
