import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.ts';
import { Browser } from '../components/Browser.tsx';
import type { ListDetail, User } from '../types.ts';

export function Shared({ user }: { user: User | null }) {
  const { token } = useParams();
  const navigate = useNavigate();
  const [list, setList] = useState<ListDetail | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api<ListDetail>('GET', `/shared/${token}`).then(setList).catch((e) => setError(e.message));
  }, [token]);

  if (!list) return <main>{error ? <p className="error" role="alert">{error}</p> : <p>Carregando...</p>}</main>;

  const copy = () =>
    api<{ id: number }>('POST', `/shared/${token}/copy`)
      .then(({ id }) => navigate(`/listas/${id}`))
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
      <p className="muted">Lista de {list.owner}. As marcações abaixo são de quem compartilhou.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <Browser list={list} />
    </main>
  );
}
