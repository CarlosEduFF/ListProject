import type { PointerEvent } from 'react';
import { effectiveStatus, isOngoing, leaves, seenEpisodes, type Children } from '../tree.ts';
import type { Wording, Work } from '../types.ts';
import { Cover } from './Cover.tsx';
import { Icon } from './Icons.tsx';
import { Segments } from './Segments.tsx';

interface Props {
  work: Work;
  tree: Children;
  words: Wording;
  onOpen: (work: Work) => void;
  onToggle?: (work: Work) => void;
  onFav?: (work: Work) => void;
  /** presente = o card pode ser arrastado para outra posição */
  onDrag?: (e: PointerEvent<HTMLElement>) => void;
}

/** Tags de idioma viram o selo curto embaixo do botão de visto. */
const LANGUAGE: Record<string, string> = { Dublado: 'Dub', Legendado: 'Leg' };

export function WorkCard({ work, tree, words, onOpen, onToggle, onFav, onDrag }: Props) {
  const status = effectiveStatus(work, tree);
  const isSet = tree.has(work.id);
  const items = leaves(work, tree);
  const done = status === 'done';
  const others = work.tags.filter((t) => !LANGUAGE[t]).slice(0, 2);
  const episodes = !isSet && work.showEps && work.epFirst !== null && work.epLast !== null
    ? `${seenEpisodes(work).size}/${work.epLast - work.epFirst + 1} ${words.short}` : null;
  return (
    <li className={`card ${status}${onDrag ? ' movable' : ''}`} data-id={work.id} onPointerDown={onDrag}
      onDragStart={onDrag && ((e) => e.preventDefault())}>
      <div className="art">
        <button className="card-open" onClick={() => onOpen(work)} aria-label={`Abrir ${work.title}`}>
          <Cover src={work.imageUrl} title={work.title} />
        </button>
        {isOngoing(work, tree) && <span className="pill ongoing">Em lançamento</span>}
        <div className="badges">
          {onToggle ? (
            <button className="seen" aria-pressed={done} aria-label={`${words.status.done}: ${work.title}`}
              title={`Marcar como ${words.status[done ? 'none' : 'done'].toLowerCase()}`} onClick={() => onToggle(work)}>
              <Icon name="check" />
            </button>
          ) : (
            done && <span className="seen" aria-pressed="true" title={words.status.done}><Icon name="check" /></span>
          )}
          {onFav ? (
            <button className="star" aria-pressed={work.fav} aria-label={`Favorito: ${work.title}`}
              title={work.fav ? 'Tirar dos favoritos' : 'Favoritar'} onClick={() => onFav(work)}>
              <Icon name="star" />
            </button>
          ) : (
            work.fav && <span className="star" aria-pressed="true" title="Favorito"><Icon name="star" /></span>
          )}
          {work.tags.filter((t) => LANGUAGE[t]).map((t) => <span key={t} className="lang" title={t}>{LANGUAGE[t]}</span>)}
        </div>
        {(status === 'doing' || status === 'want') && <span className={`pill ${status}`}>{words.status[status]}</span>}
      </div>
      {isSet && <Segments items={items} label={words.done} />}
      <strong onClick={() => onOpen(work)}>{work.title}</strong>
      <small>{[work.year, isSet ? `${items.length} itens` : episodes, ...others].filter(Boolean).join(', ')}</small>
    </li>
  );
}
