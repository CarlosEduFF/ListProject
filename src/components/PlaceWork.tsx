import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api } from '../api.ts';
import { byParent } from '../tree.ts';
import type { ListDetail, ListSummary, Work } from '../types.ts';
import { SectionPicker } from './SectionPicker.tsx';

interface Props {
  /** lista de origem; ausente ao adicionar a obra pública de outra pessoa */
  list?: ListDetail;
  work: Pick<Work, 'id' | 'title'> & Partial<Pick<Work, 'topicId' | 'parentId' | 'section'>>;
  mode: 'copy' | 'move' | 'add';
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
  const [target, setTarget] = useState<ListDetail | undefined>(list);
  const [topicId, setTopicId] = useState(work.topicId ?? 0);
  const [parentId, setParentId] = useState(work.parentId ?? null);
  const [section, setSection] = useState(work.section ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const verb = { copy: 'Copiar', move: 'Mover', add: 'Adicionar' }[mode];

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
    api<ListSummary[]>('GET', '/lists')
      .then((found) => {
        setLists(found);
        if (list) return;
        if (found.length) chooseList(found[0].id);
        else setError('Crie uma lista com um tópico antes de adicionar.');
      })
      .catch((e) => setError(e.message));
  }, []);

  async function chooseList(id: number) {
    setError('');
    try {
      const next = list && id === list.id ? list : await api<ListDetail>('GET', `/lists/${id}`);
      setTarget(next);
      setTopicId(next.topics[0]?.id ?? 0);
      setParentId(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const works = target?.works ?? [];
  const topics = target?.topics ?? [];
  const options = destinations(works, topicId, mode === 'move' ? work.id : null);
  const parent = works.find((w) => w.id === parentId);
  const sections = [...new Set(works.filter((w) => w.topicId === topicId && w.parentId === parentId && w.section).map((w) => w.section))];
  const audio = parent?.tags.filter((t) => AUDIO.test(t)) ?? [];

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!target) return;
    setBusy(true);
    setError('');
    try {
      const path = mode === 'add' ? `/public/${work.id}/copy` : `/works/${work.id}/${mode === 'copy' ? 'duplicate' : 'move'}`;
      const { id } = await api<{ id: number }>('POST', path, { topicId, parentId, section });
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
          {mode === 'move' ? 'A obra vai com as marcações dela.' : 'A cópia vem sem marcação de assistido e sem favorito.'}
        </p>
        <label>
          Lista
          <select value={target?.id ?? ''} onChange={(e) => chooseList(Number(e.target.value))}>
            {(lists.length ? lists : list ? [list] : []).map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
          </select>
        </label>
        <label>
          Tópico
          <select value={topicId} onChange={(e) => { setTopicId(Number(e.target.value)); setParentId(null); }}>
            {topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
        <label>
          Dentro de
          <select value={parentId ?? ''} onChange={(e) => setParentId(Number(e.target.value) || null)}>
            <option value="">Direto no tópico</option>
            {options.map((o) => <option key={o.work.id} value={o.work.id}>{o.label}</option>)}
          </select>
        </label>
        <SectionPicker value={section} onChange={setSection} existing={sections} insideSet={!!parentId} />
        {audio.length === 1 && <p className="muted">Vai ficar com a tag "{audio[0]}", como o conjunto escolhido.</p>}
        {target && !topics.length && <p className="muted">Essa lista ainda não tem tópicos.</p>}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="row end">
          <button type="button" onClick={() => dialog.current?.close()}>Cancelar</button>
          <button className="primary" disabled={busy || !topics.length}>{verb}</button>
        </div>
      </form>
    </dialog>
  );
}
