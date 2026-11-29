import type { ReactNode } from "react";
import { useAppStore } from "../../../store";
import { BackButton } from "../../../ui/BackButton";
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
        <BackButton onClick={popSidebarView} />
        <h2 className="view-title">{title}</h2>
      </div>
      <div className="view-body">{children}</div>
    </div>
  );
}
