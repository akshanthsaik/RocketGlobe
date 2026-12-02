import { Icon } from "../../../ui/Icon";
import "../EntityRow.css";

interface RelatedLinkProps {
  kind: string;
  title: string;
  meta?: string;
  onClick: () => void;
}

/** A row from one entity's detail view to a related entity, styled as a list row. */
export function RelatedLink({ kind, title, meta, onClick }: RelatedLinkProps) {
  return (
    <button type="button" className="entity-row" onClick={onClick}>
      <span className="entity-row-info">
        <span className="entity-row-name">{title}</span>
        <span className="entity-row-sub">
          {meta ? `${kind} · ${meta}` : kind}
        </span>
      </span>
      <Icon name="forward" size={16} className="entity-row-arrow" />
    </button>
  );
}
