import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.ts';
import { Browser } from '../components/Browser.tsx';
import type { ListDetail } from '../types.ts';

export function List() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [list, setList] = useState<ListDetail | null>(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const reload = useCallback(
    () => api<ListDetail>('GET', `/lists/${id}`).then(setList).catch((e) => setError(e.message)),
    [id],
  );
  useEffect(() => {
    reload();
  }, [reload]);

  if (!list) return <main>{error ? <p className="error" role="alert">{error}</p> : <p>Carregando...</p>}</main>;

  const link = list.shareToken && `${location.origin}/c/${list.shareToken}`;
  const act = (request: Promise<unknown>) => request.then(reload).catch((e) => setError(e.message));

  function rename() {
    const title = prompt('Novo nome da lista', list!.title)?.trim();
    if (title) act(api('PATCH', `/lists/${list!.id}`, { title }));
  }

  function remove() {
    if (confirm(`Excluir a lista "${list!.title}" com todos os tópicos e obras?`))
      api('DELETE', `/lists/${list!.id}`).then(() => navigate('/')).catch((e) => setError(e.message));
  }

  return (
    <main>
      <div className="row title">
        <h1>{list.title}</h1>
        <button className="push" onClick={rename}>Renomear</button>
        {!link && <button onClick={() => act(api('POST', `/lists/${list.id}/share`))}>Compartilhar</button>}
        <button className="danger" onClick={remove}>Excluir lista</button>
      </div>
      {link && (
        <div className="row share">
          <span>Quem tiver o link vê esta lista:</span>
          <input readOnly aria-label="Link de compartilhamento" value={link} onFocus={(e) => e.target.select()} />
          <button onClick={() => navigator.clipboard.writeText(link).then(() => setCopied(true))}>{copied ? 'Link copiado' : 'Copiar link'}</button>
          <button onClick={() => { setCopied(false); act(api('DELETE', `/lists/${list.id}/share`)); }}>Parar de compartilhar</button>
        </div>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <Browser list={list} reload={reload} />
    </main>
  );
}
