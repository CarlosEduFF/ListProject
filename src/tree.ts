import type { Status, Work } from './types.ts';

export type Children = Map<number | null, Work[]>;

export function byParent(works: Work[]): Children {
  const map: Children = new Map();
  for (const w of works) map.set(w.parentId, [...(map.get(w.parentId) ?? []), w]);
  return map;
}

/** Itens finais de um conjunto (o que de fato se assiste). Uma obra sozinha é o próprio item. */
export function leaves(work: Work, children: Children): Work[] {
  const own = children.get(work.id);
  return own ? own.flatMap((c) => leaves(c, children)) : [work];
}

export function effectiveStatus(work: Work, children: Children): Status {
  const items = leaves(work, children);
  if (items.every((w) => w.status === 'done')) return 'done';
  if (items.some((w) => w.status === 'done' || w.status === 'doing')) return 'doing';
  return items.some((w) => w.status === 'want') ? 'want' : 'none';
}

/** Em lançamento: a própria obra ou algo dentro dela. */
export function isOngoing(work: Work, children: Children): boolean {
  return work.ongoing || (children.get(work.id)?.some((c) => isOngoing(c, children)) ?? false);
}

/** Episódios vistos: obra assistida vale por todos. */
export function seenEpisodes(work: Work): Set<number> {
  if (work.epFirst === null || work.epLast === null) return new Set();
  if (work.status !== 'done') return new Set(work.epSeen);
  return new Set(Array.from({ length: work.epLast - work.epFirst + 1 }, (_, i) => work.epFirst! + i));
}
