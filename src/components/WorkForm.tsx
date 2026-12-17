import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api } from '../api.ts';
import type { Status, Wording, Work } from '../types.ts';
import { searchWiki, type WikiResult } from '../wiki.ts';
import { Cover } from './Cover.tsx';
import { PhotoPreview } from './PhotoPreview.tsx';
import { SectionPicker } from './SectionPicker.tsx';

interface Props {
  topicId: number;
  words: Wording;
  parent: Work | null;
  /** obra em edição; sem ela o formulário cria uma nova */
  work: Work | null;
  sections: string[];
  onClose: () => void;
  onSaved: () => void;
}

export function WorkForm({ topicId, words, parent, work, sections, onClose, onSaved }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [fields, setFields] = useState({
    title: work?.title ?? '',
    section: work?.section ?? '',
    year: work?.year?.toString() ?? '',
    imageUrl: work?.imageUrl ?? '',
    synopsis: work?.synopsis ?? '',
    status: (work?.status ?? 'none') as Status,
    tags: work?.tags.join(', ') ?? '',
    epFirst: work?.epFirst?.toString() ?? '',
    epLast: work?.epLast?.toString() ?? '',
  });
  const [showEpisodes, setShowEpisodes] = useState(work?.showEps ?? true);
  const [ongoing, setOngoing] = useState(work?.ongoing ?? false);
  const [query, setQuery] = useState('');
  const [lang, setLang] = useState<'pt' | 'en'>('pt');
  const [results, setResults] = useState<WikiResult[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);

  const set = (key: keyof typeof fields) => (e: { target: { value: string } }) =>
    setFields((f) => ({ ...f, [key]: e.target.value }));

  async function search() {
    const term = query.trim() || fields.title.trim();
    if (!term) return setError('Digite o nome da obra para buscar.');
    setBusy(true);
    setError('');
    try {
      setResults(await searchWiki(term, lang));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function use(r: WikiResult) {
    setFields((f) => ({
      ...f,
      title: f.title || r.title.replace(/\s*\([^)]*(filme|film|anime|série|series|mangá|manga)[^)]*\)$/i, ''),
      year: r.year?.toString() ?? f.year,
      imageUrl: r.imageUrl || f.imageUrl,
      synopsis: r.synopsis || f.synopsis,
    }));
    setResults(null);
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    setError('');
    const body = { ...fields, year: fields.year || null, epFirst: fields.epFirst || null, epLast: fields.epLast || null, showEpisodes, ongoing, tags: fields.tags.split(',') };
    try {
      if (work) await api('PATCH', `/works/${work.id}`, body);
      else await api('POST', `/topics/${topicId}/works`, { ...body, parentId: parent?.id ?? null });
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <dialog ref={dialog} onClose={onClose} aria-labelledby="form-title">
      <form onSubmit={save}>
        <h2 id="form-title">{work ? 'Editar obra' : parent ? `Adicionar em ${parent.title}` : 'Adicionar obra'}</h2>

        <fieldset className="wiki">
          <legend>Preencher pela Wikipédia</legend>
          <div className="row">
            <input
              aria-label="Nome para buscar"
              placeholder={fields.title || 'Nome do filme, série, livro...'}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  search();
                }
              }}
            />
            <select aria-label="Idioma da Wikipédia" value={lang} onChange={(e) => setLang(e.target.value as 'pt' | 'en')}>
              <option value="pt">Português</option>
              <option value="en">Inglês (mais pôsteres)</option>
            </select>
            <button type="button" onClick={search} disabled={busy}>{busy ? 'Buscando...' : 'Buscar'}</button>
          </div>
          {results && (
            <ul className="results">
              {results.length === 0 && <li>Nada encontrado. Tente outro nome ou o outro idioma.</li>}
              {results.map((r) => (
                <li key={r.title}>
                  <button type="button" onClick={() => use(r)}>
                    <Cover src={r.imageUrl} title="" />
                    <span><strong>{r.title}</strong>{r.synopsis.slice(0, 110)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </fieldset>

        <label>Título<input required maxLength={200} value={fields.title} onChange={set('title')} /></label>
        <div className="row">
          <label>Ano<input type="number" min={1000} max={2200} value={fields.year} onChange={set('year')} /></label>
          <label>
            Status
            <select value={fields.status} onChange={set('status')}>
              {Object.entries(words.status).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
        </div>
        <label className="inline"><input type="checkbox" checked={ongoing} onChange={(e) => setOngoing(e.target.checked)} />Em lançamento (ainda vai sair mais)</label>
        <SectionPicker value={fields.section} onChange={(section) => setFields((f) => ({ ...f, section }))} existing={sections} insideSet={!!parent} />
        <fieldset>
          <legend>{words.episodes}</legend>
          <div className="row">
            <label>Do {words.episode.toLowerCase()}<input type="number" min={1} max={100000} placeholder="1" value={fields.epFirst} onChange={set('epFirst')} /></label>
            <label>Até o<input type="number" min={1} max={100000} placeholder="12" value={fields.epLast} onChange={set('epLast')} /></label>
          </div>
          <label className="inline"><input type="checkbox" checked={showEpisodes} onChange={(e) => setShowEpisodes(e.target.checked)} />Mostrar os {words.episodes.toLowerCase()} na tela da obra</label>
        </fieldset>
        <label>Link da foto<input inputMode="url" placeholder="https://..." maxLength={1000} value={fields.imageUrl} onChange={set('imageUrl')} /></label>
        <PhotoPreview src={fields.imageUrl.trim()}
          onFound={(page, image) => setFields((f) => (f.imageUrl.trim() === page ? { ...f, imageUrl: image } : f))} />
        <label>Sinopse<textarea rows={5} maxLength={4000} value={fields.synopsis} onChange={set('synopsis')} /></label>
        <label>Tags, separadas por vírgula<input placeholder="dublado, favorito" value={fields.tags} onChange={set('tags')} /></label>

        {error && <p className="error" role="alert">{error}</p>}
        <div className="row end">
          <button type="button" onClick={() => dialog.current?.close()}>Cancelar</button>
          <button className="primary">Salvar obra</button>
        </div>
      </form>
    </dialog>
  );
}
