import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../api.ts';
import { BackButton } from '../components/BackButton.tsx';
import { Browser } from '../components/Browser.tsx';
import { Icon } from '../components/Icons.tsx';
import { Menu } from '../components/Menu.tsx';
import type { ListDetail } from '../types.ts';

export function List() {
  const { id } = useParams();
  const navigate = useNavigate();
  // dentro de uma obra, a seta que vale é a do caminho
  const inWork = useSearchParams()[0].has('obra');
  const [list, setList] = useState<ListDetail | null>(null);
  const [error, setError] = useState('');
  const [sharing, setSharing] = useState(false);
  const [copied, setCopied] = useState(false);

  const reload = useCallback(
    () => api<ListDetail>('GET', `/lists/${id}`).then(setList).catch((e) => setError(e.message)),
    [id],
  );
  useEffect(() => {
    reload();
  }, [reload]);

  if (!list) return <main>{error ? <p className="error" role="alert">{error}</p> : <p className="muted">Carregando...</p>}</main>;

  const link = list.shareToken && `${location.origin}/c/${list.shareToken}`;
  const act = (request: Promise<unknown>) => request.then(reload).catch((e) => setError(e.message));

  function share() {
    setSharing(!sharing);
    if (!link) act(api('POST', `/lists/${list!.id}/share`));
  }

  function rename() {
    const title = prompt('Novo nome da lista', list!.title)?.trim();
    if (title) act(api('PATCH', `/lists/${list!.id}`, { title }));
  }

  function togglePublic() {
    if (!list!.isPublic && !confirm(`Deixar "${list!.title}" pública? Qualquer pessoa com conta poderá ver e copiar tudo o que está nela, inclusive o que você adicionar depois.`)) return;
    act(api('PATCH', `/lists/${list!.id}`, { isPublic: !list!.isPublic }));
  }

  function duplicate() {
    api<{ id: number }>('POST', `/lists/${list!.id}/duplicate`)
      .then(({ id }) => {
        setList(null);
        setSharing(false);
        navigate(`/listas/${id}`);
      })
      .catch((e) => setError(e.message));
  }

  function remove() {
    if (confirm(`Excluir a lista "${list!.title}" com todos os tópicos e obras?`))
      api('DELETE', `/lists/${list!.id}`).then(() => navigate('/')).catch((e) => setError(e.message));
  }

  return (
    <main>
      <div className="row title">
        {!inWork && <BackButton to="Minhas listas" onClick={() => navigate('/')} />}
        <h1>{list.title}</h1>
        {list.isPublic && <span className="muted">Lista pública</span>}
        <button className="push" aria-expanded={sharing} onClick={share}><Icon name="link" />Compartilhar</button>
        <Menu label="Opções da lista" className="icon" button={<Icon name="more" />}>
          <button onClick={rename}>Renomear lista</button>
          <button onClick={duplicate}>Duplicar lista</button>
          <a href={`/api/lists/${list.id}/export.docx`} download><Icon name="download" />Exportar em Word</a>
          <a href={`/api/lists/${list.id}/export.json`} download><Icon name="download" />Exportar em JSON</a>
          <button onClick={togglePublic}>{list.isPublic ? 'Tornar lista privada' : 'Tornar lista pública'}</button>
          <button className="danger" onClick={remove}>Excluir lista</button>
        </Menu>
      </div>
      {sharing && link && (
        <div className="row share">
          <span>Quem tiver o link vê esta lista:</span>
          <input readOnly aria-label="Link de compartilhamento" value={link} onFocus={(e) => e.target.select()} />
          <button className="primary" onClick={() => navigator.clipboard.writeText(link).then(() => setCopied(true))}>{copied ? 'Link copiado' : 'Copiar link'}</button>
          <button onClick={() => { setCopied(false); setSharing(false); act(api('DELETE', `/lists/${list.id}/share`)); }}>Parar de compartilhar</button>
        </div>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <Browser list={list} reload={reload} />
    </main>
  );
}
