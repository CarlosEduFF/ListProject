import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.ts';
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
      <h1>Minhas listas</h1>
      <form className="row new-list" onSubmit={create}>
        <input required maxLength={80} aria-label="Nome da nova lista" placeholder="Nome da nova lista" value={title} onChange={(e) => setTitle(e.target.value)} />
        <button className="primary">Criar lista</button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      {lists?.length === 0 && <p className="empty">Você ainda não tem listas. Dê um nome à primeira acima.</p>}
      <ul className="lists">
        {lists?.map((l) => (
          <li key={l.id}>
            <Link to={`/listas/${l.id}`}>
              <strong>{l.title}</strong>
              <span>{l.works === 1 ? '1 obra' : `${l.works} obras`}{l.shareToken ? ', compartilhada' : ''}</span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
