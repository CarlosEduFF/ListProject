import { useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api.ts';
import { BackButton } from './BackButton.tsx';
import { startDrag } from '../drag.ts';
import { byParent, effectiveStatus, isOngoing, leaves } from '../tree.ts';
import { wording, type ListDetail, type Status, type Work } from '../types.ts';
import { Cover } from './Cover.tsx';
import { Episodes } from './Episodes.tsx';
import { Icon } from './Icons.tsx';
import { Menu } from './Menu.tsx';
import { MoveTopic } from './MoveTopic.tsx';
import { PlaceWork } from './PlaceWork.tsx';
import { Progress } from './Progress.tsx';
import { Segments } from './Segments.tsx';
import { Synopsis } from './Synopsis.tsx';
import { WorkCard } from './WorkCard.tsx';
import { WorkForm } from './WorkForm.tsx';

interface Props {
  list: ListDetail;
  /** ausente = visita a uma lista compartilhada (somente leitura) */
  reload?: () => Promise<unknown>;
}

/** Tópicos, grade de obras e a tela de um conjunto. */
export function Browser({ list, reload }: Props) {
  const [params, setParams] = useSearchParams();
  const [term, setTerm] = useState('');
  const [status, setStatus] = useState<Status | ''>('');
  const [tag, setTag] = useState('');
  const [form, setForm] = useState<{ work: Work | null; parent: Work | null } | null>(null);
  const [newTopic, setNewTopic] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [onlyFav, setOnlyFav] = useState(false);
  const [onlyOngoing, setOnlyOngoing] = useState(false);
  const [moving, setMoving] = useState(false);
  const [placing, setPlacing] = useState<{ work: Work; mode: 'copy' | 'move' } | null>(null);
  // a ordem recém-arrastada aparece na hora, antes de o servidor responder
  const [reordered, setReordered] = useState<Work[] | null>(null);
  const navigate = useNavigate();
  // a lista secreta não publica nem sai do lugar
  const secret = list.id < 0;

  const tree = byParent(reordered ?? list.works);
  const open = list.works.find((w) => w.id === Number(params.get('obra')));
  const topic = list.topics.find((t) => t.id === (open?.topicId ?? Number(params.get('topico')))) ?? list.topics[0];
  const words = wording(topic?.name);
  const statuses = Object.entries(words.status) as [Status, string][];
  const roots = (tree.get(null) ?? []).filter((w) => w.topicId === topic?.id);
  const topicItems = roots.flatMap((w) => leaves(w, tree));
  const tags = [...new Set(list.works.filter((w) => w.topicId === topic?.id).flatMap((w) => w.tags))].sort();
  const matching = roots.filter(
    (w) => (!term || w.title.toLowerCase().includes(term.toLowerCase())) && (!tag || w.tags.includes(tag)),
  );
  // um conjunto aparece nos favoritos se ele ou algo dentro dele for favorito
  const hasFav = (w: Work): boolean => w.fav || (tree.get(w.id)?.some(hasFav) ?? false);
  const favorites = matching.filter(hasFav);
  const ongoing = matching.filter((w) => isOngoing(w, tree));
  const visible = (onlyFav ? favorites : matching).filter(
    (w) => (!status || effectiveStatus(w, tree) === status) && (!onlyOngoing || isOngoing(w, tree)),
  );

  async function act(request: () => Promise<unknown>) {
    setError('');
    try {
      await request();
      await reload?.();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const show = (work: Work) => {
    setParams({ obra: String(work.id) });
    window.scrollTo(0, 0);
  };
  const mark = (work: Work, next: Status) => act(() => api('POST', `/works/${work.id}/mark`, { status: next }));
  const toggle = reload && ((work: Work) => mark(work, effectiveStatus(work, tree) === 'done' ? 'none' : 'done'));

  const favorite = reload && ((work: Work) => act(() => api('PATCH', `/works/${work.id}`, { fav: !work.fav })));

  function addTopic(e: FormEvent) {
    e.preventDefault();
    act(async () => {
      const { id } = await api<{ id: number }>('POST', `/lists/${list.id}/topics`, { name: newTopic });
      setNewTopic(null);
      setParams({ topico: String(id) });
    });
  }

  function renameTopic() {
    const name = topic && prompt('Novo nome do tópico', topic.name)?.trim();
    if (name) act(() => api('PATCH', `/topics/${topic.id}`, { name }));
  }

  function removeTopic() {
    if (!topic || !confirm(`Excluir o tópico "${topic.name}" e todas as obras dele?`)) return;
    setParams({});
    act(() => api('DELETE', `/topics/${topic.id}`));
  }

  function removeWork(work: Work) {
    const inside = tree.has(work.id) ? ' e tudo o que está dentro' : '';
    if (!confirm(`Excluir "${work.title}"${inside}?`)) return;
    setParams(work.parentId ? { obra: String(work.parentId) } : { topico: String(work.topicId) });
    act(() => api('DELETE', `/works/${work.id}`));
  }

  /** Põe a obra arrastada antes ou depois da outra; em outro grupo, ela passa a ser dele. */
  function reorder(draggedId: number, targetId: number, after: boolean) {
    const all = reordered ?? list.works;
    const dragged = all.find((w) => w.id === draggedId);
    if (!dragged) return;
    const siblings = all.filter((w) => w.topicId === dragged.topicId && w.parentId === dragged.parentId);
    // grupo por grupo, como na tela, para mover uma obra não trocar os grupos de lugar
    const ordered = [...new Set(siblings.map((w) => w.section))].flatMap((s) => siblings.filter((w) => w.section === s));
    const next = ordered.filter((w) => w !== dragged);
    const target = next.find((w) => w.id === targetId);
    if (!target) return;
    next.splice(next.indexOf(target) + (after ? 1 : 0), 0, { ...dragged, section: target.section });
    setReordered([...all.filter((w) => !siblings.includes(w)), ...next]);
    act(() => api('POST', `/topics/${dragged.topicId}/order`, {
      parentId: dragged.parentId, ids: next.map((w) => w.id), id: dragged.id, section: target.section,
    })).finally(() => setReordered(null));
  }

  const grid = (works: Work[]) => (
    <ul className="grid">
      {works.map((w) => <WorkCard key={w.id} work={w} tree={tree} words={words} onOpen={show} onToggle={toggle} onFav={favorite}
        onDrag={reload && ((e) => startDrag(e, reorder))} />)}
    </ul>
  );

  /** Renomeia ou desfaz um grupo do tópico (parentId nulo) ou de um conjunto. */
  const regroup = (parentId: number | null, from: string, to: string) =>
    act(() => api('POST', `/topics/${topic!.id}/sections`, { parentId, from, to }));

  /** As obras separadas pelos grupos delas, na ordem em que os grupos aparecem. */
  const grouped = (works: Work[], parentId: number | null, fallback: string) =>
    [...new Set(works.map((w) => w.section))].map((s) => (
      <section key={s}>
        <div className="group-head">
          <h3>{s || fallback}</h3>
          {reload && s && (
            <Menu label={`Opções do grupo ${s}`} className="icon" button={<Icon name="more" size={16} />}>
              <button onClick={() => {
                const to = prompt('Novo nome do grupo', s)?.trim();
                if (to && to !== s) regroup(parentId, s, to);
              }}>Renomear grupo</button>
              <button onClick={() => {
                if (confirm(`Remover o grupo "${s}"? As obras continuam na lista, sem grupo.`)) regroup(parentId, s, '');
              }}>Remover grupo</button>
            </Menu>
          )}
        </div>
        {grid(works.filter((w) => w.section === s))}
      </section>
    ));

  let body;
  if (open) {
    const path: Work[] = [];
    for (let w: Work | undefined = open; w; ) {
      path.unshift(w);
      const parentId: number | null = w.parentId;
      w = list.works.find((x) => x.id === parentId);
    }
    const children = tree.get(open.id) ?? [];
    const items = leaves(open, tree);
    const withEpisodes = [open, ...items].filter((w) => w.epFirst !== null);
    const showing = withEpisodes.some((w) => w.showEps);
    body = (
      <article>
        <nav className="path" aria-label="Caminho">
          <BackButton to={path.at(-2)?.title ?? topic?.name ?? list.title}
            onClick={() => (path.length > 1 ? show(path.at(-2)!) : setParams({ topico: String(open.topicId) }))} />
          <button className="link" onClick={() => setParams({ topico: String(open.topicId) })}>{topic?.name}</button>
          {path.map((w) => (
            <button key={w.id} className="link" aria-current={w.id === open.id} onClick={() => show(w)}>{w.title}</button>
          ))}
        </nav>
        <header className="work">
          {open.imageUrl && <span className="backdrop" aria-hidden="true"><img src={open.imageUrl} alt="" /></span>}
          {reload && (
            <Menu label="Opções da obra" className="icon" button={<Icon name="more" />}>
              <button onClick={() => setForm({ work: null, parent: open })}>Adicionar item dentro</button>
              <button onClick={() => setForm({ work: open, parent: path.at(-2) ?? null })}>Editar</button>
              <button onClick={() => act(() => api('PATCH', `/works/${open.id}`, { ongoing: !open.ongoing }))}>
                {open.ongoing ? 'Desmarcar em lançamento' : 'Marcar em lançamento'}
              </button>
              <button onClick={() => setPlacing({ work: open, mode: 'copy' })}>Copiar para...</button>
              <button onClick={() => setPlacing({ work: open, mode: 'move' })}>Mover para...</button>
              {!secret && (
                <button onClick={() => act(() => api('PATCH', `/works/${open.id}`, { isPublic: !open.isPublic }))}>
                  {open.isPublic ? 'Tornar privado' : 'Tornar público'}
                </button>
              )}
              {withEpisodes.length > 0 && (
                <button onClick={() => act(() => api('POST', `/works/${open.id}/show-episodes`, { show: !showing }))}>
                  {`${showing ? 'Ocultar' : 'Mostrar'} ${words.episodes.toLowerCase()}`}
                </button>
              )}
              <button className="danger" onClick={() => removeWork(open)}>Excluir</button>
            </Menu>
          )}
          <Cover src={open.imageUrl} title={open.title} />
          <div>
            <h2>{open.title}</h2>
            <p className="tags">
              {[open.year, ...open.tags].filter(Boolean).map((t) => <span key={String(t)}>{t}</span>)}
              {isOngoing(open, tree) && <span>Em lançamento</span>}
              {reload && open.isPublic && <span title="Outras pessoas podem ver e adicionar">Público</span>}
            </p>
            {children.length > 0 && (
              <div className="progress">
                <Segments items={items} label={words.done} />
                {items.filter((w) => w.status === 'done').length} de {items.length} {words.done}
              </div>
            )}
            <Synopsis key={open.id} text={open.synopsis} />
            {reload && (
              <div className="row">
                <select aria-label={children.length > 0 ? 'Marcar tudo como' : 'Marcar como'} value={effectiveStatus(open, tree)}
                  onChange={(e) => mark(open, e.target.value as Status)}>
                  {statuses.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
                <button aria-pressed={open.fav} className="fav-button" onClick={() => favorite?.(open)}>
                  <Icon name="star" />{open.fav ? 'Favorito' : 'Favoritar'}
                </button>
              </div>
            )}
          </div>
        </header>
        {open.showEps && <Episodes key={open.id} words={words} work={open} reload={reload} onError={setError} />}
        {grouped(children, open.id, 'Itens')}
      </article>
    );
  } else if (topic) {
    body = (
      <>
        <div className="row filters">
          <span className="search">
            <Icon name="search" />
            <input type="search" aria-label="Buscar no tópico" placeholder={`Buscar em ${topic.name}`} value={term} onChange={(e) => setTerm(e.target.value)} />
          </span>
          {tags.length > 0 && (
            <select aria-label="Filtrar por tag" value={tag} onChange={(e) => setTag(e.target.value)}>
              <option value="">Todas as tags</option>
              {tags.map((t) => <option key={t}>{t}</option>)}
            </select>
          )}
          {reload && (
            <>
              <button className="primary push" onClick={() => setForm({ work: null, parent: null })}><Icon name="plus" />Adicionar obra</button>
              <Menu label="Opções do tópico" className="icon" button={<Icon name="more" />}>
                <button onClick={renameTopic}>Renomear tópico</button>
                {!secret && <button onClick={() => setMoving(true)}>Mover para outra lista</button>}
                <button className="danger" onClick={removeTopic}>Excluir tópico</button>
              </Menu>
            </>
          )}
        </div>
        <div className="row between">
          <div className="chips" role="group" aria-label="Filtrar">
            <button aria-pressed={!status} onClick={() => setStatus('')}>Tudo <b>{matching.length}</b></button>
            <button aria-pressed={onlyFav} onClick={() => setOnlyFav(!onlyFav)}><Icon name="star" size={14} />Favoritos <b>{favorites.length}</b></button>
            {(ongoing.length > 0 || onlyOngoing) && (
              <button aria-pressed={onlyOngoing} onClick={() => setOnlyOngoing(!onlyOngoing)}>Em lançamento <b>{ongoing.length}</b></button>
            )}
            {statuses.map(([k, v]) => {
              const count = matching.filter((w) => effectiveStatus(w, tree) === k).length;
              return count > 0 || status === k ? (
                <button key={k} aria-pressed={status === k} onClick={() => setStatus(status === k ? '' : k)}>{v} <b>{count}</b></button>
              ) : null;
            })}
          </div>
          <Progress done={topicItems.filter((w) => w.status === 'done').length} total={topicItems.length} label={words.done} />
        </div>
        {visible.length > 0 ? (visible.some((w) => w.section) ? grouped(visible, null, 'Sem grupo') : grid(visible)) : (
          <p className="empty">
            {roots.length ? 'Nenhuma obra combina com o filtro.' : reload ? 'Este tópico está vazio. Comece por "Adicionar obra".' : 'Este tópico está vazio.'}
          </p>
        )}
      </>
    );
  } else {
    body = (
      <p className="empty">
        {reload ? 'Crie o primeiro tópico, como Animes, Filmes, Livros ou Jogos, para começar a adicionar obras.' : 'Esta lista ainda não tem tópicos.'}
      </p>
    );
  }

  return (
    <>
      <div className="topics">
        {list.topics.map((t) => (
          <button key={t.id} aria-current={t.id === topic?.id} onClick={() => setParams({ topico: String(t.id) })}>{t.name}</button>
        ))}
        {reload && (newTopic === null ? (
          <button className="add-topic" onClick={() => setNewTopic('')}><Icon name="plus" size={16} />Tópico</button>
        ) : (
          <form onSubmit={addTopic}>
            <input required autoFocus maxLength={60} aria-label="Nome do novo tópico" placeholder="Nome do tópico" value={newTopic}
              onChange={(e) => setNewTopic(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setNewTopic(null)} />
            <button className="primary">Criar</button>
          </form>
        ))}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {body}
      {moving && topic && (
        <MoveTopic topic={topic} currentList={list.id} onClose={() => setMoving(false)}
          onMoved={(listId) => {
            setMoving(false);
            navigate(`/listas/${listId}?topico=${topic.id}`);
          }} />
      )}
      {placing && (
        <PlaceWork list={list} {...placing} onClose={() => setPlacing(null)}
          onDone={async (listId, workId) => {
            setPlacing(null);
            if (listId === list.id) {
              await reload?.();
              setParams({ obra: String(workId) });
            } else navigate(`/listas/${listId}?obra=${workId}`);
            window.scrollTo(0, 0);
          }} />
      )}
      {form && topic && (
        <WorkForm
          topicId={topic.id}
          words={words}
          parent={form.parent}
          work={form.work}
          sections={list.works.filter((w) => w.topicId === topic.id && w.parentId === (form.parent?.id ?? null) && w.section).map((w) => w.section)}
          onClose={() => setForm(null)}
          onSaved={() => {
            setForm(null);
            reload?.();
          }}
        />
      )}
    </>
  );
}
