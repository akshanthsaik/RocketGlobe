import type { Fact } from "./facts";

/** Label and value in two aligned columns, one hairline per fact. */
export function FactList({ facts }: { facts: Fact[] }) {
  return (
    <dl className="fact-list">
      {facts.map((fact) => (
        <div key={fact.k} className="fact-row">
          <dt className="fact-key">{fact.k}</dt>
          <dd className="fact-value">{fact.v}</dd>
        </div>
      ))}
    </dl>
  );
}
