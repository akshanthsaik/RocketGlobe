export function StatRow({
  stats,
}: {
  stats: { label: string; value: number }[];
}) {
  return (
    <div className="view-stats">
      {stats.map((stat) => (
        <div key={stat.label} className="view-stat">
          <div className="view-stat-value">{stat.value}</div>
          <div className="view-stat-label">{stat.label}</div>
        </div>
      ))}
    </div>
  );
}
