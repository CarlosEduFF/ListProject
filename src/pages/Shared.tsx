import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.ts';
import { Browser } from '../components/Browser.tsx';
import type { ListDetail, User } from '../types.ts';

/** Visita somente leitura: pelo link compartilhado (token) ou por uma lista pública (id). */
export function Shared({ user }: { user: User | null }) {
  const { token, id } = useParams();
  const source = token ? `/shared/${token}` : `/public-lists/${id}`;
  const navigate = useNavigate();
  const [list, setList] = useState<ListDetail | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api<ListDetail>('GET', source).then(setList).catch((e) => setError(e.message));
  }, [source]);

  if (!list) return <main>{error ? <p className="error" role="alert">{error}</p> : <p>Carregando...</p>}</main>;

  const copy = () =>
    api<{ id: number }>('POST', `${source}/copy`)
      .then((made) => navigate(`/listas/${made.id}`))
      .catch((e) => setError(e.message));

  return (
    <main>
      <div className="row title">
        <h1>{list.title}</h1>
        {user ? (
          <button className="primary push" onClick={copy}>Copiar para minhas listas</button>
        ) : (
          <button className="push" onClick={() => navigate('/', { state: { back: `/c/${token}` } })}>Entrar para copiar</button>
        )}
      </div>
      <p className="muted">Lista de {list.owner}.{token && ' As marcações abaixo são de quem compartilhou.'}</p>
      {error && <p className="error" role="alert">{error}</p>}
      <Browser list={list} />
    </main>
  );
}
