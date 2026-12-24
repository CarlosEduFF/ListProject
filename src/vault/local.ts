/**
 * As ações da tela de lista, feitas no conteúdo já decifrado em vez de no servidor. Os ids são
 * negativos para nunca se confundirem com os do banco.
 */
import { byParent } from '../tree.ts';
import type { ListDetail, Status, Work } from '../types.ts';

export const SECRET_ID = -1;
export type Content = Pick<ListDetail, 'topics' | 'works'>;
type Body = Record<string, any>;

const AUDIO = /^(dublado|legendado)$/i;
const number = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v));
const fail = (message: string): never => { throw new Error(message); };
const required = (v: unknown, field: string) => String(v ?? '').trim() || fail(`Preencha o campo "${field}".`);

function workFields(body: Body): Partial<Work> {
  const out: Body = {};
  if ('title' in body) out.title = required(body.title, 'título');
  for (const key of ['section', 'synopsis', 'imageUrl']) if (key in body) out[key] = String(body[key]).trim();
  if (out.imageUrl && !/^(https?:\/\/|\/capas\/)/i.test(out.imageUrl)) fail('O link da foto precisa começar com http:// ou https://.');
  for (const key of ['year', 'epFirst', 'epLast']) if (key in body) out[key] = number(body[key]);
  if ('epFirst' in out || 'epLast' in out) {
    const { epFirst: first = null, epLast: last = null } = out;
    if ((first === null) !== (last === null)) fail('Preencha o primeiro e o último episódio, ou deixe os dois vazios.');
    if (first !== null && (last < first || last - first >= 3000)) fail('A faixa de episódios precisa ir do menor para o maior, com até 3000 episódios.');
  }
  for (const key of ['fav', 'ongoing', 'status']) if (key in body) out[key] = body[key];
  if ('showEpisodes' in body) out.showEps = body.showEpisodes === true;
  if ('tags' in body) out.tags = [...new Set((body.tags as string[]).map((t) => t.trim()).filter(Boolean))].slice(0, 20);
  return out;
}

function inside(works: Work[], root: Work) {
  const tree = byParent(works);
  const all = (w: Work): Work[] => [w, ...(tree.get(w.id) ?? []).flatMap(all)];
  return all(root);
}

/** Aplica a ação no conteúdo (alterando-o) e devolve o que o servidor devolveria. */
export function apply(content: Content, method: string, path: string, body: Body = {}): unknown {
  const [, kind, rawId, action] = path.split('/');
  const id = Number(rawId);
  const nextId = () => Math.min(SECRET_ID, ...content.topics.map((t) => t.id), ...content.works.map((w) => w.id)) - 1;
  const route = `${method} ${kind}${action ? `/${action}` : ''}`;

  if (route === 'POST lists/topics') {
    const made = { id: nextId(), name: required(body.name, 'nome do tópico') };
    content.topics.push(made);
    return { id: made.id };
  }

  if (kind === 'topics') {
    const topic = content.topics.find((t) => t.id === id) ?? fail('Tópico não encontrado.');
    const siblings = (parentId: number | null) => content.works.filter((w) => w.topicId === id && w.parentId === parentId);
    if (route === 'PATCH topics') topic.name = required(body.name, 'nome do tópico');
    else if (route === 'DELETE topics') {
      content.topics = content.topics.filter((t) => t !== topic);
      content.works = content.works.filter((w) => w.topicId !== id);
    } else if (route === 'POST topics/sections') {
      for (const w of siblings(body.parentId ?? null)) if (w.section === body.from) w.section = String(body.to).trim();
    } else if (route === 'POST topics/order') {
      const group = siblings(body.parentId ?? null);
      const moved = group.find((w) => w.id === body.id);
      if (moved) moved.section = body.section;
      const order: number[] = body.ids;
      group.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
      content.works = [...content.works.filter((w) => !group.includes(w)), ...group];
    } else if (route === 'POST topics/works') {
      const made: Work = {
        id: nextId(), topicId: id, parentId: body.parentId ?? null, section: '', title: '', year: null, imageUrl: '', synopsis: '',
        status: 'none', tags: [], fav: false, epFirst: null, epLast: null, epSeen: [], showEps: true, isPublic: false, ongoing: false,
        ...workFields({ ...body, title: body.title ?? '' }),
      };
      content.works.push(made);
      return { id: made.id };
    } else fail('A lista secreta não faz isso.');
    return null;
  }

  const work = content.works.find((w) => w.id === id) ?? fail('Obra não encontrada.');
  const all = inside(content.works, work);
  if (route === 'PATCH works') {
    const fields = workFields(body);
    if ('status' in fields && fields.status !== 'doing') work.epSeen = [];
    Object.assign(work, fields, { isPublic: false });
  } else if (route === 'DELETE works') content.works = content.works.filter((w) => !all.includes(w));
  else if (route === 'POST works/mark') {
    const status = body.status as Status;
    for (const w of all) Object.assign(w, { status, epSeen: status === 'doing' ? w.epSeen : [] });
  } else if (route === 'POST works/show-episodes') for (const w of all) w.showEps = body.show === true;
  else if (route === 'POST works/episode') {
    const { epFirst: first, epLast: last } = work;
    const n = Number(body.n);
    if (first === null || last === null || !Number.isInteger(n) || n < first || n > last) return fail('Esse episódio não existe nesta obra.');
    const total = last - first + 1;
    const seen = new Set(work.status === 'done' ? Array.from({ length: total }, (_, i) => first + i) : work.epSeen);
    if (body.seen === true) seen.add(n);
    else seen.delete(n);
    const list = [...seen].filter((e) => e >= first && e <= last).sort((a, b) => a - b);
    work.status = list.length === total ? 'done' : list.length ? 'doing' : work.status === 'want' ? 'want' : 'none';
    work.epSeen = work.status === 'done' ? [] : list;
  } else if (route === 'POST works/duplicate' || route === 'POST works/move') {
    const topicId: number = body.topicId ?? work.topicId;
    if (!content.topics.some((t) => t.id === topicId)) fail('Tópico não encontrado.');
    const parentId: number | null = body.topicId == null ? work.parentId : (body.parentId ?? null);
    const section: string = body.topicId == null ? work.section : String(body.section ?? '').trim();
    const parent = content.works.find((w) => w.id === parentId);
    if (parentId !== null && parent?.topicId !== topicId) fail('O conjunto escolhido não pertence a este tópico.');
    const found = body.topicId == null ? [] : (parent?.tags.filter((t) => AUDIO.test(t)) ?? []);
    const tags = (w: Work) => found.length === 1 && (w === work || w.tags.some((t) => AUDIO.test(t)))
      ? [...w.tags.filter((t) => !AUDIO.test(t)), found[0]] : [...w.tags];

    if (route === 'POST works/move') {
      if (all.some((w) => w.id === parentId)) fail('Não dá para colocar uma obra dentro dela mesma.');
      for (const w of all) Object.assign(w, { topicId, tags: tags(w) });
      Object.assign(work, { parentId, section });
      // vai para o fim do lugar novo
      content.works = [...content.works.filter((w) => w !== work), work];
      return { id };
    }
    const first = nextId();
    const ids = new Map(all.map((w, i) => [w.id, first - i]));
    content.works.push(...all.map((w) => ({
      ...w, id: ids.get(w.id)!, topicId, tags: tags(w), status: 'none' as const, epSeen: [], fav: false,
      parentId: w === work ? parentId : ids.get(w.parentId!)!, section: w === work ? section : w.section,
    })));
    return { id: first };
  } else fail('A lista secreta não faz isso.');
  return null;
}
