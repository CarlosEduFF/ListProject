/**
 * Leva a "Minha Estante" (pasta hub) para uma conta já criada no app.
 *
 *   npm run importar -- seu@email.com [caminho\do\minha-estante-AAAA-MM-DD.json]
 *
 * Sem o caminho, usa o backup mais novo que achar na pasta Downloads.
 */
import { copyFileSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { insertWorks, openDb, type Db, type NewWork } from './db.ts';

interface Entry { text: string }
interface Item {
  id: string; category: string; title: string; kind?: string; group?: string; franchise?: string; detail?: string;
  year?: number; entries?: Entry[]; tags?: string[]; image?: string; summary?: string; seen?: boolean;
}
interface Override {
  image?: string; summary?: string; year?: number; seen?: boolean; fav?: boolean; dub?: boolean;
  rating?: number; note?: string; eps?: number[]; eseen?: Record<string, boolean>;
}
export interface Backup { overrides?: Record<string, Override>; custom?: Item[] }
export interface Library { items: Item[]; entryCovers: Record<string, string>; itemCovers: Record<string, string> }

type Status = 'done' | 'doing' | 'want' | 'none';
interface Node { title: string; section?: string; year?: number | null; image?: string; summary?: string; status?: Status; tags?: string[]; fav?: boolean; epFirst?: number; epLast?: number; children?: Node[] }

const TOPICS: [string, string][] = [
  ['anime', 'Animes'], ['filmes', 'Filmes & Séries'], ['disney', 'Disney'], ['marvel', 'Marvel'],
  ['games', 'Games PS2'], ['mangas', 'Mangás'], ['livros', 'Livros'],
];
const SECTIONS: Record<string, string> = { Temporada: 'Temporadas', Filme: 'Filmes', OVAs: 'OVAs', Especiais: 'Especiais', Especial: 'Especiais', 'Live Action': 'Live Action' };
const ORDER = ['Temporadas', 'Filmes', 'OVAs', 'Especiais', 'Live Action'];

export function readLibrary(hub: string): Library {
  const json = (s: string) => JSON.parse(s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1));
  const covers = readFileSync(join(hub, 'data', 'obras.js'), 'utf8').split('\n');
  return {
    items: json(readFileSync(join(hub, 'data', 'library.js'), 'utf8')).items,
    entryCovers: json(covers[0]),
    itemCovers: json(covers[1]),
  };
}

const yearOf = (text: string) => Number(/\((\d{4})[^)]*\)/.exec(text)?.[1]) || null;
const noYear = (text: string) => text.replace(/\s*\(\d{4}[^)]*\)\s*/g, ' ').trim();

function buildNodes(library: Library, backup: Backup) {
  const items = library.items.concat(backup.custom ?? []).map((it) => {
    const o = backup.overrides?.[it.id] ?? {};
    const dub = o.dub ?? (it.tags ?? []).includes('Dublado');
    return { ...it, o, dub, seen: o.seen ?? it.seen ?? true, year: o.year ?? it.year, image: o.image ?? library.itemCovers[it.id] ?? it.image, summary: o.summary ?? it.summary };
  });
  type Merged = (typeof items)[number];

  const episodeRange = (it: Merged): [number, number] | null => {
    const m = /Ep\.?\s*:?\s*(\d+)\s*(?:a|à|á|-|–|ao?)\s*(\d+)/i.exec([it.detail, ...(it.entries ?? []).map((e) => e.text)].join(' '));
    if (!m) return null;
    const [first, last] = [Number(m[1]), Number(m[2])];
    return first >= 1 && last >= first && last - first < 3000 ? [first, last] : null;
  };

  const itemStatus = (it: Merged): Status => {
    const range = episodeRange(it);
    if (it.o.eps && range) {
      const total = range[1] - range[0] + 1;
      if (it.o.eps.length >= total) return 'done';
      if (it.o.eps.length > 0) return 'doing';
      return 'none';
    }
    if (it.seen) return 'done';
    return it.group === 'Séries Netflix' ? 'want' : 'none';
  };

  const extraTags = (it: Merged) => {
    const tags: string[] = [];
    if (it.category === 'anime') tags.push(it.dub ? 'Dublado' : 'Legendado');
    if (it.category === 'marvel' && it.group) tags.push(it.group.split(/ \(|:/)[0].slice(0, 30));
    if (it.o.rating) tags.push(`nota ${it.o.rating}`);
    return tags;
  };

  /** Um item da estante; com várias linhas vira um conjunto. */
  const node = (it: Merged): Node => {
    const base: Node = {
      title: it.title, year: it.year, image: it.image,
      summary: [it.summary, it.o.note && `Minha nota: ${it.o.note}`].filter(Boolean).join('\n\n'),
      status: itemStatus(it), tags: extraTags(it), fav: !!it.o.fav,
    };
    const range = episodeRange(it);
    const entries = it.entries ?? [];
    if (entries.length < 2) return range ? { ...base, epFirst: range[0], epLast: range[1] } : base;
    return {
      ...base,
      children: entries.map((e) => ({
        title: noYear(e.text), year: yearOf(e.text), image: library.entryCovers[e.text] ?? '',
        status: (it.o.eseen?.[e.text] ?? it.seen) ? 'done' : 'none',
      })),
    };
  };

  /** Franquias de anime: um conjunto por franquia e idioma, com os grupos dentro. */
  const animes = (list: Merged[]): Node[] => {
    const groups = new Map<string, Merged[]>();
    for (const it of list) {
      const key = it.franchise && it.franchise !== 'Outros animes' ? `${it.franchise}|${it.dub}` : it.id;
      groups.set(key, [...(groups.get(key) ?? []), it]);
    }
    return [...groups.values()].map((members) => {
      if (members.length === 1) return node(members[0]);
      const first = members.find((m) => m.kind === 'Temporada') ?? members[0];
      const children = members.flatMap((m) => {
        const section = SECTIONS[m.kind ?? ''] ?? 'Outros';
        const own = node(m);
        // OVAs e especiais: cada nome vira um item, sem um nível a mais
        return own.children ? own.children.map((c) => ({ ...c, section, image: c.image || m.image, tags: own.tags })) : [{ ...own, section }];
      });
      children.sort((a, b) => ORDER.indexOf(a.section) - ORDER.indexOf(b.section));
      return {
        title: first.franchise!, year: Math.min(...members.map((m) => m.year || 9999)) % 9999 || null,
        image: first.image, summary: first.summary, tags: [first.dub ? 'Dublado' : 'Legendado'], children,
      };
    });
  };

  return TOPICS.map(([category, name]) => {
    let list = items.filter((i) => i.category === category);
    if (category === 'disney') list = [...list].sort((a, b) => (a.year || 9999) - (b.year || 9999));
    // na Marvel, as divisões da lista (MCU, Fox, fora da cronologia...) viram grupos
    const grouped = (it: Merged): Node => ({ ...node(it), section: category === 'marvel' ? (it.group ?? '').slice(0, 60) : '' });
    return { name, works: category === 'anime' ? animes(list) : list.map(grouped) };
  }).filter((t) => t.works.length);
}

export async function importLibrary(db: Db, userId: number, library: Library, backup: Backup) {
  const topics = buildNodes(library, backup);
  let total = 0;

  await db.tx(async (q) => {
    const newId = async (sql: string, args: (string | number)[]) => (await q.query<{ id: number }>(sql + ' RETURNING id', args))[0].id;
    const listId = await newId('INSERT INTO lists (user_id, title) VALUES ($1, $2)', [userId, 'Minha Estante']);
    const works: NewWork[] = [];

    const add = (topicId: number, parentKey: number | null, n: Node) => {
      let image = n.image ?? '';
      if (image.startsWith('data/capas/')) image = '/capas/' + basename(image);
      else if (!/^(https?:\/\/|\/capas\/)/i.test(image)) image = '';
      const key = works.length + 1;
      works.push({
        key, parentKey, topicId, section: n.section ?? '', title: n.title.slice(0, 200), year: n.year ?? null, imageUrl: image,
        synopsis: (n.summary ?? '').slice(0, 4000), status: n.status ?? 'none', tags: n.tags ?? [],
        fav: n.fav, epFirst: n.epFirst, epLast: n.epLast,
      });
      for (const child of n.children ?? []) add(topicId, key, child);
    };

    for (const t of topics) {
      const topicId = await newId('INSERT INTO topics (list_id, name) VALUES ($1, $2)', [listId, t.name]);
      for (const work of t.works) add(topicId, null, work);
    }
    await insertWorks(q, works);
    total = works.length;
  });
  return { total, topics: topics.map((t) => `${t.name}: ${t.works.length}`) };
}

function newestBackup(dir: string) {
  return readdirSync(dir)
    .filter((f) => /^minha-estante-.*\.json$/i.test(f))
    .map((f) => join(dir, f))
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];
}

async function main() {
  const root = join(import.meta.dirname, '..');
  const hub = join(root, '..', 'hub');
  const [email, path] = process.argv.slice(2);
  if (!email) throw new Error('Diga o e-mail da sua conta: npm run importar -- seu@email.com');

  const db = await openDb({ url: process.env.DATABASE_URL, dir: process.env.PG_DIR ?? join(root, 'data', 'pg') });
  const [user] = await db.query<{ id: number }>('SELECT id FROM users WHERE email = $1', [email.toLowerCase()]);
  if (!user) throw new Error(`Não há conta com ${email}. Crie a conta no app (npm start) e rode de novo.`);
  if ((await db.query("SELECT 1 FROM lists WHERE user_id = $1 AND title = 'Minha Estante'", [user.id])).length)
    throw new Error('Essa conta já tem a lista "Minha Estante". Exclua-a no app antes de importar de novo.');

  const file = path ? resolve(path) : newestBackup(join(root, '..', '..'));
  const backup: Backup = file ? JSON.parse(readFileSync(file, 'utf8')) : {};
  console.log(file ? `Marcações do navegador: ${file}` : 'Nenhum backup encontrado: importando sem as marcações feitas no navegador.');

  // capas guardadas como arquivo no hub
  const source = join(hub, 'data', 'capas');
  for (const dir of [join(root, 'public', 'capas'), join(root, 'dist', 'capas')]) {
    mkdirSync(dir, { recursive: true });
    for (const f of readdirSync(source)) copyFileSync(join(source, f), join(dir, f));
  }

  const result = await importLibrary(db, user.id, readLibrary(hub), backup);
  console.log(`Importado: ${result.total} itens.\n${result.topics.join('\n')}`);
  await db.close();
}

if (import.meta.main) {
  main().catch((e: Error) => {
    console.error(e.message);
    process.exit(1);
  });
}
