import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.ts';
import { Icon } from '../components/Icons.tsx';
import { Progress } from '../components/Progress.tsx';
import type { ListSummary } from '../types.ts';

export function Home() {
  const [lists, setLists] = useState<ListSummary[] | null>(null);
  const [title, setTitle] = useState('');
  const [error, setError] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    api<ListSummary[]>('GET', '/lists').then(setLists).catch((e) => setError(e.message));
  }, []);

  async function create(e: FormEvent) {
    e.preventDefault();
    try {
      const { id } = await api<{ id: number }>('POST', '/lists', { title });
      navigate(`/listas/${id}`);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <main>
      <div className="row between">
        <h1>Minhas listas</h1>
        <form className="row" onSubmit={create}>
          <input required maxLength={80} aria-label="Nome da nova lista" placeholder="Nome da nova lista" value={title} onChange={(e) => setTitle(e.target.value)} />
          <button className="primary"><Icon name="plus" />Criar lista</button>
        </form>
      </div>
      <Link to="/secreta" className="vault-link"><Icon name="eyeOff" />Lista secreta</Link>
      {error && <p className="error" role="alert">{error}</p>}
      {!lists && !error && <p className="muted">Carregando...</p>}
      {lists?.length === 0 && <p className="empty">Você ainda não tem listas. Dê um nome à primeira acima.</p>}
      <ul className="lists">
        {lists?.map((l) => (
          <li key={l.id}>
            <Link to={`/listas/${l.id}`}>
              <span className="mosaic" aria-hidden="true">
                {l.covers.map((src, i) => <img key={i} src={src} alt="" loading="lazy" />)}
              </span>
              <span className="info">
                <strong>{l.title}</strong>
                <small>
                  {l.works === 1 ? '1 obra' : `${l.works} obras`}
                  {l.shareToken && <span className="shared"><Icon name="link" size={14} />compartilhada</span>}
                  {l.isPublic && <span className="shared"><Icon name="eye" size={14} />pública</span>}
                </small>
                <Progress done={l.done} total={l.total} />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
