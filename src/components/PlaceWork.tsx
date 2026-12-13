import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api } from '../api.ts';
import { byParent } from '../tree.ts';
import type { ListDetail, ListSummary, Work } from '../types.ts';

interface Props {
  list: ListDetail;
  work: Work;
  mode: 'copy' | 'move';
  onClose: () => void;
  onDone: (listId: number, workId: number) => void;
}

const AUDIO = /^(dublado|legendado)$/i;

/** Conjuntos que podem receber a obra, com o caminho e o áudio para não confundir os de mesmo nome. */
function destinations(works: Work[], topicId: number, skip: number | null) {
  const tree = byParent(works);
  const out: { work: Work; label: string }[] = [];
  const walk = (w: Work, above: string) => {
    if (w.id === skip) return; // não dá para pôr a obra dentro dela mesma
    const audio = w.tags.filter((t) => AUDIO.test(t));
    const label = above + w.title + (!above && audio.length ? ` (${audio.join(', ')})` : '');
    if (!above || tree.has(w.id)) out.push({ work: w, label });
    tree.get(w.id)?.forEach((c) => walk(c, `${label} › `));
  };
  (tree.get(null) ?? []).filter((w) => w.topicId === topicId).forEach((w) => walk(w, ''));
  return out.sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));
}

/** Escolhe para onde copiar ou mover uma obra: lista, tópico, conjunto e grupo. */
export function PlaceWork({ list, work, mode, onClose, onDone }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [lists, setLists] = useState<ListSummary[]>([]);
  const [target, setTarget] = useState<ListDetail>(list);
  const [topicId, setTopicId] = useState(work.topicId);
  const [parentId, setParentId] = useState(work.parentId);
  const [section, setSection] = useState(work.section);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const verb = mode === 'copy' ? 'Copiar' : 'Mover';

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
    api<ListSummary[]>('GET', '/lists').then(setLists).catch((e) => setError(e.message));
  }, []);

  async function chooseList(id: number) {
    setError('');
    try {
      const next = id === list.id ? list : await api<ListDetail>('GET', `/lists/${id}`);
      setTarget(next);
      setTopicId(next.topics[0]?.id ?? 0);
      setParentId(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const options = destinations(target.works, topicId, mode === 'move' ? work.id : null);
  const parent = target.works.find((w) => w.id === parentId);
  const sections = [...new Set(target.works.filter((w) => w.parentId === parentId && w.section).map((w) => w.section))];
  const audio = parent?.tags.filter((t) => AUDIO.test(t)) ?? [];

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const path = mode === 'copy' ? 'duplicate' : 'move';
      const { id } = await api<{ id: number }>('POST', `/works/${work.id}/${path}`, { topicId, parentId, section: parentId ? section : '' });
      onDone(target.id, id);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <dialog ref={dialog} onClose={onClose} aria-labelledby="place-title">
      <form onSubmit={submit}>
        <h2 id="place-title">{verb} "{work.title}"</h2>
        <p className="muted">
          {mode === 'copy' ? 'A cópia vem sem marcação de assistido e sem favorito.' : 'A obra vai com as marcações dela.'}
        </p>
        <label>
          Lista
          <select value={target.id} onChange={(e) => chooseList(Number(e.target.value))}>
            {(lists.length ? lists : [list]).map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
          </select>
        </label>
        <label>
          Tópico
          <select value={topicId} onChange={(e) => { setTopicId(Number(e.target.value)); setParentId(null); }}>
            {target.topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
        <label>
          Dentro de
          <select value={parentId ?? ''} onChange={(e) => setParentId(Number(e.target.value) || null)}>
            <option value="">Direto no tópico</option>
            {options.map((o) => <option key={o.work.id} value={o.work.id}>{o.label}</option>)}
          </select>
        </label>
        {parentId && (
          <label>
            Grupo dentro do conjunto
            <input list="place-sections" maxLength={60} placeholder="Temporadas, Filmes, OVAs..." value={section} onChange={(e) => setSection(e.target.value)} />
            <datalist id="place-sections">
              {sections.map((s) => <option key={s} value={s} />)}
            </datalist>
          </label>
        )}
        {audio.length === 1 && <p className="muted">Vai ficar com a tag "{audio[0]}", como o conjunto escolhido.</p>}
        {!target.topics.length && <p className="muted">Essa lista ainda não tem tópicos.</p>}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="row end">
          <button type="button" onClick={() => dialog.current?.close()}>Cancelar</button>
          <button className="primary" disabled={busy || !target.topics.length}>{verb}</button>
        </div>
      </form>
    </dialog>
  );
}
