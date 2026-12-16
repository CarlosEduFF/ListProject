import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.ts';
import { Cover } from '../components/Cover.tsx';
import { Icon } from '../components/Icons.tsx';
import { PlaceWork } from '../components/PlaceWork.tsx';
import type { PublicWork } from '../types.ts';

/** Obras que outras pessoas deixaram públicas, para adicionar às próprias listas. */
export function Explore() {
  const [term, setTerm] = useState('');
  const [works, setWorks] = useState<PublicWork[] | null>(null);
  const [adding, setAdding] = useState<PublicWork | null>(null);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    let current = true; // uma resposta atrasada não pode trocar o resultado da busca mais nova
    const wait = setTimeout(() => {
      api<PublicWork[]>('GET', `/public?q=${encodeURIComponent(term)}`)
        .then((found) => { if (current) { setWorks(found); setError(''); } })
        .catch((e) => { if (current) setError(e.message); });
    }, 300);
    return () => { current = false; clearTimeout(wait); };
  }, [term]);

  return (
    <main>
      <h1>Explorar</h1>
      <p className="muted">Obras que outras pessoas deixaram públicas. Para publicar uma sua, abra a obra e escolha "Tornar público".</p>
      <div className="row filters">
        <span className="search">
          <Icon name="search" />
          <input type="search" aria-label="Buscar obras públicas" placeholder="Buscar pelo título" maxLength={100} value={term} onChange={(e) => setTerm(e.target.value)} />
        </span>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {!works && !error && <p className="muted">Carregando...</p>}
      {works?.length === 0 && <p className="empty">{term ? 'Nada público com esse título.' : 'Ninguém publicou nada ainda.'}</p>}
      <ul className="grid">
        {works?.map((w) => (
          <li key={w.id} className="card">
            <div className="art"><Cover src={w.imageUrl} title={w.title} /></div>
            <strong>{w.title}</strong>
            <small>{[w.year, w.topic, ...w.tags].filter(Boolean).join(', ')}</small>
            <small>Por {w.owner}</small>
            {w.inside.length > 0 && (
              <details>
                <summary>{w.inside.length === 1 ? '1 item dentro' : `${w.inside.length} itens dentro`}</summary>
                <ul>{w.inside.map((title, i) => <li key={i}>{title}</li>)}</ul>
              </details>
            )}
            <button className="primary" onClick={() => setAdding(w)}><Icon name="plus" />Adicionar</button>
          </li>
        ))}
      </ul>
      {adding && (
        <PlaceWork work={{ id: adding.id, title: adding.title }} mode="add" onClose={() => setAdding(null)}
          onDone={(listId, workId) => navigate(`/listas/${listId}?obra=${workId}`)} />
      )}
    </main>
  );
}
