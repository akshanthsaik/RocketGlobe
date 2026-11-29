import { useEffect } from "react";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { useAppStore } from "../../store";
import { Breadcrumbs } from "./Breadcrumbs";
import { SidebarContent } from "./SidebarContent";
import { useResizableWidth } from "./useResizableWidth";
import "./Sidebar.css";

export function Sidebar() {
  const sidebarOpen = useAppStore((s) => s.sidebarOpen);
  const toggleSidebar = useAppStore((s) => s.toggleSidebar);

  // On narrow screens the sidebar is a fixed-width drawer over the globe.
  const isMobile = useMediaQuery("(max-width: 767px)");
  const { width, startResize } = useResizableWidth(!isMobile);

  useEffect(() => {
    if (!isMobile || !sidebarOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") toggleSidebar();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isMobile, sidebarOpen, toggleSidebar]);

  if (!sidebarOpen) return null;

  return (
    <>
      {isMobile && (
        <div
          className="sidebar-backdrop visible"
          onClick={toggleSidebar}
          aria-hidden="true"
        />
      )}
      <aside
        className="sidebar open"
        style={isMobile ? undefined : { width: `${width}px` }}
        aria-label="Sidebar"
      >
        <Breadcrumbs />
        <div className="sidebar-content">
          <SidebarContent />
        </div>
        <div
          className="sidebar-resize-handle"
          onMouseDown={startResize}
          aria-hidden="true"
        />
      </aside>
    </>
  );
}
