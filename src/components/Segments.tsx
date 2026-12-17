import type { Work } from '../types.ts';

/** Um segmento por item do conjunto: dá para ver o que falta sem abrir. */
export function Segments({ items, label }: { items: Work[]; label: string }) {
  const done = items.filter((w) => w.status === 'done').length;
  const many = items.length > 30;
  return (
    <span className="segments" role="img" aria-label={`${done} de ${items.length} ${label}`}>
      {many ? (
        <>
          <i className="done" style={{ flexGrow: done }} />
          <i style={{ flexGrow: items.length - done }} />
        </>
      ) : (
        items.map((w) => <i key={w.id} className={w.status} title={w.title} />)
      )}
    </span>
  );
}
