export function Progress({ done, total }: { done: number; total: number }) {
  if (!total) return null;
  const percent = Math.floor((done / total) * 100);
  return (
    <div className="meter">
      <span role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label="Assistidos">
        <i style={{ width: `${percent}%` }} />
      </span>
      <small>{done} de {total} assistidos ({percent}%)</small>
    </div>
  );
}
