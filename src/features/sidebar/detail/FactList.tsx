/** Label and value in two aligned columns, one hairline per fact. */
export function FactList({ facts }: { facts: [string, string][] }) {
  return (
    <dl className="fact-list">
      {facts.map(([label, value]) => (
        <div key={label} className="fact-row">
          <dt className="fact-key">{label}</dt>
          <dd className="fact-value">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
