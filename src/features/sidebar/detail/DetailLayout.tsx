import type { ReactNode } from "react";
import { useAppStore } from "../../../store";
import { Icon } from "../../../ui/Icon";
import "./Detail.css";

/** Fixed header with a back button over a scrolling body. */
export function DetailLayout({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const popSidebarView = useAppStore((s) => s.popSidebarView);

  return (
    <div className="detail-view">
      <div className="view-header">
        <button type="button" className="back-btn" onClick={popSidebarView}>
          <Icon name="back" size={22} />
        </button>
        <h2 className="view-title">{title}</h2>
      </div>
      <div className="view-body">{children}</div>
    </div>
  );
}
