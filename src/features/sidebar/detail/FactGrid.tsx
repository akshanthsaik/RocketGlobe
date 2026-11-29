import type { Fact } from "./facts";

export function FactGrid({ facts }: { facts: Fact[] }) {
  return (
    <div className="fact-grid">
      {facts.map((fact) => (
        <div key={fact.k} className="fact">
          <div className="fact-key">{fact.k}</div>
          <div className="fact-value">{fact.v}</div>
        </div>
      ))}
    </div>
  );
}
