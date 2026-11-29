import "./PadFocusCard.css";

interface PadFocusCardProps {
  padName: string;
  agencyName: string | null;
}

export function PadFocusCard({ padName, agencyName }: PadFocusCardProps) {
  return (
    <div className="pad-focus-card" role="status" aria-live="polite">
      <div className="pad-focus-kicker">Focusing</div>
      <div className="pad-focus-name">{padName}</div>
      {agencyName && <div className="pad-focus-agency">{agencyName}</div>}
    </div>
  );
}
