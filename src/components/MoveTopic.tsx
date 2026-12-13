import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api } from '../api.ts';
import type { ListSummary, Topic } from '../types.ts';

interface Props {
  topic: Topic;
  currentList: number;
  onClose: () => void;
  onMoved: (listId: number) => void;
}

export function MoveTopic({ topic, currentList, onClose, onMoved }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [lists, setLists] = useState<ListSummary[]>([]);
  const [target, setTarget] = useState('new');
  const [title, setTitle] = useState(topic.name);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
    api<ListSummary[]>('GET', '/lists').then((all) => setLists(all.filter((l) => l.id !== currentList))).catch((e) => setError(e.message));
  }, [currentList]);

  async function move(e: FormEvent) {
    e.preventDefault();
    try {
      const { listId } = await api<{ listId: number }>('POST', `/topics/${topic.id}/move`, target === 'new' ? { title } : { listId: Number(target) });
      onMoved(listId);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <dialog ref={dialog} onClose={onClose} aria-labelledby="move-title">
      <form onSubmit={move}>
        <h2 id="move-title">Mover "{topic.name}"</h2>
        <p className="muted">O tópico vai com todas as obras e marcações.</p>
        <label>
          Para onde
          <select value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="new">Uma lista nova</option>
            {lists.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
          </select>
        </label>
        {target === 'new' && <label>Nome da lista nova<input required maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} /></label>}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="row end">
          <button type="button" onClick={() => dialog.current?.close()}>Cancelar</button>
          <button className="primary">Mover tópico</button>
        </div>
      </form>
    </dialog>
  );
}
