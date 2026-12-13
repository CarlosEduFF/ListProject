import { useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../api.ts';
import { byParent, effectiveStatus, leaves } from '../tree.ts';
import { STATUS_LABEL, type ListDetail, type Status, type Work } from '../types.ts';
import { Cover } from './Cover.tsx';
import { Segments } from './Segments.tsx';
import { Synopsis } from './Synopsis.tsx';
import { WorkCard } from './WorkCard.tsx';
import { WorkForm } from './WorkForm.tsx';

interface Props {
  list: ListDetail;
  /** ausente = visita a uma lista compartilhada (somente leitura) */
  reload?: () => Promise<unknown>;
}

const statusOptions = Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>);

/** Tópicos, grade de obras e a tela de um conjunto. */
export function Browser({ list, reload }: Props) {
  const [params, setParams] = useSearchParams();
  const [term, setTerm] = useState('');
  const [status, setStatus] = useState<Status | ''>('');
  const [tag, setTag] = useState('');
  const [form, setForm] = useState<{ work: Work | null; parent: Work | null } | null>(null);
  const [newTopic, setNewTopic] = useState('');
  const [error, setError] = useState('');

  const tree = byParent(list.works);
  const open = list.works.find((w) => w.id === Number(params.get('obra')));
  const topic = list.topics.find((t) => t.id === (open?.topicId ?? Number(params.get('topico')))) ?? list.topics[0];
  const roots = (tree.get(null) ?? []).filter((w) => w.topicId === topic?.id);
  const tags = [...new Set(list.works.filter((w) => w.topicId === topic?.id).flatMap((w) => w.tags))].sort();
  const visible = roots.filter(
    (w) =>
      (!term || w.title.toLowerCase().includes(term.toLowerCase())) &&
      (!status || effectiveStatus(w, tree) === status) &&
      (!tag || w.tags.includes(tag)),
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

  const show = (work: Work) => setParams({ obra: String(work.id) });
  const mark = (work: Work, next: Status) => act(() => api('POST', `/works/${work.id}/mark`, { status: next }));
  const toggle = reload && ((work: Work) => mark(work, effectiveStatus(work, tree) === 'done' ? 'none' : 'done'));

  function addTopic(e: FormEvent) {
    e.preventDefault();
    act(async () => {
      const { id } = await api<{ id: number }>('POST', `/lists/${list.id}/topics`, { name: newTopic });
      setNewTopic('');
      setParams({ topico: String(id) });
    });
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

  const grid = (works: Work[]) => (
    <ul className="grid">
      {works.map((w) => <WorkCard key={w.id} work={w} tree={tree} onOpen={show} onToggle={toggle} />)}
    </ul>
  );

  let body;
  if (open) {
    const path: Work[] = [];
    for (let w: Work | undefined = open; w; ) {
      path.unshift(w);
      const parentId: number | null = w.parentId;
      w = list.works.find((x) => x.id === parentId);
    }
    const children = tree.get(open.id) ?? [];
    const sections = [...new Set(children.map((c) => c.section))];
    const items = leaves(open, tree);
    body = (
      <article>
        <nav className="path" aria-label="Caminho">
          <button className="link" onClick={() => setParams({ topico: String(open.topicId) })}>{topic?.name}</button>
          {path.map((w) => (
            <button key={w.id} className="link" aria-current={w.id === open.id} onClick={() => show(w)}>{w.title}</button>
          ))}
        </nav>
        <header className="work">
          <Cover src={open.imageUrl} title={open.title} />
          <div>
            <h2>{open.title}</h2>
            {open.year && <p className="muted">{open.year}</p>}
            {open.tags.length > 0 && <p className="tags">{open.tags.map((t) => <span key={t}>{t}</span>)}</p>}
            {children.length > 0 && (
              <div className="progress">
                <Segments items={items} />
                {items.filter((w) => w.status === 'done').length} de {items.length} assistidos
              </div>
            )}
            <Synopsis key={open.id} text={open.synopsis} />
            {reload && (
              <div className="row">
                <label className="inline">
                  {children.length > 0 ? 'Marcar tudo como' : 'Marcar como'}
                  <select value={effectiveStatus(open, tree)} onChange={(e) => mark(open, e.target.value as Status)}>
                    {statusOptions}
                  </select>
                </label>
                <button className="primary" onClick={() => setForm({ work: null, parent: open })}>Adicionar item dentro</button>
                <button onClick={() => setForm({ work: open, parent: path.at(-2) ?? null })}>Editar</button>
                <button className="danger" onClick={() => removeWork(open)}>Excluir</button>
              </div>
            )}
          </div>
        </header>
        {sections.map((s) => (
          <section key={s}>
            <h3>{s || 'Itens'}</h3>
            {grid(children.filter((c) => c.section === s))}
          </section>
        ))}
      </article>
    );
  } else if (topic) {
    body = (
      <>
        <div className="row filters">
          <input type="search" aria-label="Buscar no tópico" placeholder="Buscar" value={term} onChange={(e) => setTerm(e.target.value)} />
          <select aria-label="Filtrar por status" value={status} onChange={(e) => setStatus(e.target.value as Status | '')}>
            <option value="">Todos os status</option>
            {statusOptions}
          </select>
          {tags.length > 0 && (
            <select aria-label="Filtrar por tag" value={tag} onChange={(e) => setTag(e.target.value)}>
              <option value="">Todas as tags</option>
              {tags.map((t) => <option key={t}>{t}</option>)}
            </select>
          )}
          {reload && (
            <>
              <button className="primary push" onClick={() => setForm({ work: null, parent: null })}>Adicionar obra</button>
              <button className="danger" onClick={removeTopic}>Excluir tópico</button>
            </>
          )}
        </div>
        {visible.length > 0 ? grid(visible) : (
          <p className="empty">
            {roots.length ? 'Nenhuma obra combina com o filtro.' : reload ? 'Este tópico está vazio. Comece por "Adicionar obra".' : 'Este tópico está vazio.'}
          </p>
        )}
      </>
    );
  } else {
    body = (
      <p className="empty">
        {reload ? 'Crie o primeiro tópico, como Animes, Filmes ou Livros, para começar a adicionar obras.' : 'Esta lista ainda não tem tópicos.'}
      </p>
    );
  }

  return (
    <>
      <div className="topics">
        {list.topics.map((t) => (
          <button key={t.id} aria-current={t.id === topic?.id} onClick={() => setParams({ topico: String(t.id) })}>{t.name}</button>
        ))}
        {reload && (
          <form onSubmit={addTopic}>
            <input required maxLength={60} aria-label="Nome do novo tópico" placeholder="Novo tópico" value={newTopic} onChange={(e) => setNewTopic(e.target.value)} />
            <button>Criar</button>
          </form>
        )}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {body}
      {form && topic && (
        <WorkForm
          topicId={topic.id}
          parent={form.parent}
          work={form.work}
          sections={list.works.filter((w) => w.parentId === form.parent?.id && w.section).map((w) => w.section)}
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
