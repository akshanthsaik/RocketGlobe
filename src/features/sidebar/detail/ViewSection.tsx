import type { ReactNode } from "react";

interface ViewSectionProps {
  title: string;
  /** Shown right-aligned on the title line. */
  count?: number;
  children: ReactNode;
}

/** A full-bleed run of rows under a ruled, labelled head. */
export function ViewSection({ title, count, children }: ViewSectionProps) {
  return (
    <section className="view-section">
      <div className="view-section-header">
        <h3 className="view-section-title">{title}</h3>
        {count != null && (
          <span className="view-section-count">{count.toLocaleString()}</span>
        )}
      </div>
      {children}
    </section>
  );
}
