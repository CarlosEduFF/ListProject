import { useEffect, useRef, useState } from 'react';
import { api } from '../api.ts';
import { seenEpisodes } from '../tree.ts';
import type { Wording, Work } from '../types.ts';

interface Props {
  work: Work;
  words: Wording;
  /** ausente = somente leitura */
  reload?: () => Promise<unknown>;
  onError: (message: string) => void;
}

/** Um botão por episódio. O clique aparece na hora; o envio vai em fila. */
export function Episodes({ work, words, reload, onError }: Props) {
  const [seen, setSeen] = useState(() => seenEpisodes(work));
  const queue = useRef(Promise.resolve());
  const waiting = useRef(0);

  // quando o servidor responde (ou o conjunto é marcado de uma vez), vale o que ele diz
  useEffect(() => {
    if (!waiting.current) setSeen(seenEpisodes(work));
  }, [work]);

  if (work.epFirst === null || work.epLast === null) return null;
  const numbers = Array.from({ length: work.epLast - work.epFirst + 1 }, (_, i) => work.epFirst! + i);

  function toggle(n: number) {
    const next = !seen.has(n);
    setSeen((old) => {
      const copy = new Set(old);
      if (next) copy.add(n);
      else copy.delete(n);
      return copy;
    });
    waiting.current++;
    queue.current = queue.current.then(async () => {
      try {
        await api('POST', `/works/${work.id}/episode`, { n, seen: next });
      } catch (e) {
        onError((e as Error).message);
      }
      if (--waiting.current === 0) await reload?.();
    });
  }

  return (
    <section>
      <h3>{words.episodes} <small className="muted">{seen.size} de {numbers.length} {words.seen}s</small></h3>
      <ul className="episodes">
        {numbers.map((n) => (
          <li key={n}>
            <button aria-pressed={seen.has(n)} disabled={!reload} onClick={() => toggle(n)}
              title={`${words.episode} ${n}: ${seen.has(n) ? words.seen : words.unseen}`}>
              {n}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
