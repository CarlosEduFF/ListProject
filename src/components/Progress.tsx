export function Progress({ done, total, label = 'assistidos' }: { done: number; total: number; label?: string }) {
  if (!total) return null;
  const percent = Math.floor((done / total) * 100);
  return (
    <div className="meter">
      <span role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
        <i style={{ width: `${percent}%` }} />
      </span>
      <small>{done} de {total} {label} ({percent}%)</small>
    </div>
  );
}
