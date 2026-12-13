import { effectiveStatus, leaves, type Children } from '../tree.ts';
import { STATUS_LABEL, type Work } from '../types.ts';
import { Cover } from './Cover.tsx';
import { Segments } from './Segments.tsx';

interface Props {
  work: Work;
  tree: Children;
  onOpen: (work: Work) => void;
  onToggle?: (work: Work) => void;
}

export function WorkCard({ work, tree, onOpen, onToggle }: Props) {
  const status = effectiveStatus(work, tree);
  const isSet = tree.has(work.id);
  const items = leaves(work, tree);
  const label = status === 'done' ? '✓ Assistido' : STATUS_LABEL[status];
  return (
    <li className="card">
      <button className="card-open" onClick={() => onOpen(work)}>
        <Cover src={work.imageUrl} title={work.title} />
        <strong>{work.title}</strong>
        <small>{[work.year, isSet ? `${items.length} itens` : null].filter(Boolean).join(', ')}</small>
      </button>
      {isSet && <Segments items={items} />}
      {onToggle ? (
        <button className={`mark ${status}`} aria-pressed={status === 'done'} onClick={() => onToggle(work)}>{label}</button>
      ) : (
        <span className={`mark ${status}`}>{label}</span>
      )}
      {work.tags.length > 0 && (
        <p className="tags">{work.tags.slice(0, 3).map((t) => <span key={t}>{t}</span>)}</p>
      )}
    </li>
  );
}
