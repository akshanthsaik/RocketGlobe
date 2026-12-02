import type { ReactNode } from "react";
import { Pressable } from "../../ui/Pressable";
import "./EntityRow.css";

/** What one entity kind puts in its list rows. */
export interface EntityRowContent {
  name: string;
  /** A square thumbnail column, e.g. an agency logo. */
  media?: ReactNode;
  /**
   * Sits beside the name on a wrapping title line. Pass `null` to keep the
   * title line with nothing beside the name; omit it for a plain name.
   */
  badge?: ReactNode;
  sub?: string | null;
}

interface EntityRowProps extends EntityRowContent {
  launchCount: number;
  onOpen: () => void;
}

export function EntityRow({
  name,
  launchCount,
  onOpen,
  media,
  badge,
  sub,
}: EntityRowProps) {
  const nameEl = <div className="entity-row-name">{name}</div>;

  return (
    <Pressable
      className={`entity-row${media ? " has-media" : ""}`}
      onPress={onOpen}
      label={`Open details for ${name}`}
    >
      {media && <div className="entity-row-media">{media}</div>}
      <div className="entity-row-info">
        {badge === undefined ? (
          nameEl
        ) : (
          <div className="entity-row-title">
            {nameEl}
            {badge}
          </div>
        )}
        {sub && <div className="entity-row-sub">{sub}</div>}
      </div>
      <div className="entity-row-count">{launchCount.toLocaleString()}</div>
    </Pressable>
  );
}
