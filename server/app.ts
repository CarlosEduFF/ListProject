import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { API_TOKEN_PREFIX, checkPassword, currentUser, endSession, hashPassword, sessionUser, sha, startSession } from './auth.ts';
import { insertWorks, type Db, type Param } from './db.ts';
import { exportDocx, exportJson } from './export.ts';
import { findImage } from './find-image.ts';
import { openapi } from './openapi.ts';
import type { Work } from '../src/types.ts';

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function newPassword(value: unknown) {
  const password = typeof value === 'string' ? value : '';
  if (password.length < 8 || password.length > 200) throw new HttpError(400, 'A senha precisa ter pelo menos 8 caracteres.');
  return password;
}

function validEmail(value: unknown) {
  const email = text(value, 'e-mail', 200).toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new HttpError(400, 'Digite um e-mail válido.');
  return email;
}

/** Maiúsculas e espaços nas pontas não contam: é algo que a pessoa vai digitar de memória. */
function secretWord(value: unknown) {
  const word = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (word.length < 6 || word.length > 100) throw new HttpError(400, 'A palavra secreta precisa ter pelo menos 6 caracteres.');
  return word;
}

const STATUSES = ['done', 'doing', 'want', 'none'];
const AUDIO = /^(dublado|legendado)$/i;

/** id vindo de fora: o que não for um inteiro válido vira 0, que não existe em nenhuma tabela */
const toId = (value: unknown) => {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 && n < 2 ** 31 ? n : 0;
};

function text(value: unknown, field: string, max: number, required = true) {
  const v = typeof value === 'string' ? value.trim() : '';
  if (required && !v) throw new HttpError(400, `Preencha o campo "${field}".`);
  if (v.length > max) throw new HttpError(400, `O campo "${field}" passou de ${max} caracteres.`);
  return v;
}

/** Valida os campos de uma obra; devolve só os que vieram no corpo. */
function workFields(body: Record<string, unknown>) {
  const out: Record<string, string | number | boolean | null> = {};
  if ('title' in body) out.title = text(body.title, 'título', 200);
  if ('section' in body) out.section = text(body.section, 'grupo', 60, false);
  if ('synopsis' in body) out.synopsis = text(body.synopsis, 'sinopse', 4000, false);
  if ('imageUrl' in body) {
    const url = text(body.imageUrl, 'link da foto', 1000, false);
    if (url && !/^(https?:\/\/|\/capas\/)/i.test(url)) throw new HttpError(400, 'O link da foto precisa começar com http:// ou https://.');
    out.image_url = url;
  }
  if ('year' in body) {
    const year = body.year === null || body.year === '' ? null : Number(body.year);
    if (year !== null && (!Number.isInteger(year) || year < 1000 || year > 2200)) throw new HttpError(400, 'Ano inválido.');
    out.year = year;
  }
  for (const [key, column] of [['epFirst', 'ep_first'], ['epLast', 'ep_last']] as const) {
    if (!(key in body)) continue;
    const n = body[key] === null || body[key] === '' ? null : Number(body[key]);
    if (n !== null && (!Number.isInteger(n) || n < 1 || n > 100000)) throw new HttpError(400, 'Número de episódio inválido.');
    out[column] = n;
  }
  const first = out.ep_first;
  const last = out.ep_last;
  if (('ep_first' in out || 'ep_last' in out) && (typeof first === 'number') !== (typeof last === 'number'))
    throw new HttpError(400, 'Preencha o primeiro e o último episódio, ou deixe os dois vazios.');
  if (typeof first === 'number' && typeof last === 'number' && (last < first || last - first >= 3000))
    throw new HttpError(400, 'A faixa de episódios precisa ir do menor para o maior, com até 3000 episódios.');
  if ('fav' in body) out.fav = body.fav === true;
  if ('ongoing' in body) out.ongoing = body.ongoing === true;
  if ('isPublic' in body) out.is_public = body.isPublic === true;
  if ('showEpisodes' in body) out.show_eps = body.showEpisodes === true;
  if ('status' in body) {
    if (!STATUSES.includes(body.status as string)) throw new HttpError(400, 'Status inválido.');
    out.status = body.status as string;
  }
  if ('tags' in body) {
    const tags = Array.isArray(body.tags) ? body.tags : [];
    out.tags = JSON.stringify([...new Set(tags.map((t) => text(t, 'tag', 30, false)).filter(Boolean))].slice(0, 20));
  }
  return out;
}

export function createApp(db: Db, distDir?: string) {
  const app = express();
  // a imagem de fundo vem reduzida pelo navegador, mas ainda passa do limite das outras rotas
  app.use('/api/me/theme', express.json({ limit: '1mb' }));
  app.use('/api/me/vault', express.json({ limit: '6mb' }));
  app.use(express.json({ limit: '100kb' }));

  // atrás do proxy da hospedagem, o IP do visitante vem no cabeçalho
  if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1);

  const all = <T>(sql: string, ...args: Param[]) => db.query<T>(sql, args);
  const one = async <T>(sql: string, ...args: Param[]): Promise<T | undefined> => (await db.query<T>(sql, args))[0];
  const run = async (sql: string, ...args: Param[]) => { await db.query(sql, args); };
  const insert = async (sql: string, ...args: Param[]) => (await db.query<{ id: number }>(sql + ' RETURNING id', args))[0].id;

  async function user(req: Request) {
    const u = await currentUser(db, req);
    if (!u) throw new HttpError(401, 'Entre na sua conta para continuar.');
    return u;
  }

  // Todo acesso de escrita passa por aqui: o registro precisa pertencer ao usuário da sessão.
  async function ownList(req: Request, id: unknown) {
    const me = await user(req);
    const list = await one<{ id: number; title: string; share_token: string | null; is_public: boolean }>(
      'SELECT id, title, share_token, is_public FROM lists WHERE id = $1 AND user_id = $2', toId(id), me.id);
    if (!list) throw new HttpError(404, 'Lista não encontrada.');
    return list;
  }
  async function ownTopic(req: Request, id: unknown) {
    const topic = await one<{ id: number; list_id: number }>('SELECT id, list_id FROM topics WHERE id = $1', toId(id));
    if (!topic) throw new HttpError(404, 'Tópico não encontrado.');
    await ownList(req, topic.list_id);
    return topic;
  }
  async function ownWork(req: Request, id: unknown) {
    const work = await one<{ id: number; topic_id: number }>('SELECT id, topic_id FROM works WHERE id = $1', toId(id));
    if (!work) throw new HttpError(404, 'Obra não encontrada.');
    await ownTopic(req, work.topic_id);
    return work;
  }

  async function listContent(listId: number) {
    const topics = await all<{ id: number; name: string }>('SELECT id, name FROM topics WHERE list_id = $1 ORDER BY id', listId);
    const rows = await all<{
      id: number; topicId: number; parentId: number | null; section: string; title: string; year: number | null;
      imageUrl: string; synopsis: string; status: string; tags: string;
      epFirst: number | null; epLast: number | null; epSeen: string; showEps: boolean; fav: boolean; isPublic: boolean; ongoing: boolean;
    }>(
      `SELECT w.id, w.topic_id AS "topicId", w.parent_id AS "parentId", w.section, w.title, w.year,
              w.image_url AS "imageUrl", w.synopsis, w.status, w.tags, w.fav, w.is_public AS "isPublic", w.ongoing,
              w.ep_first AS "epFirst", w.ep_last AS "epLast", w.ep_seen AS "epSeen", w.show_eps AS "showEps"
       FROM works w JOIN topics t ON t.id = w.topic_id WHERE t.list_id = $1 ORDER BY w.position, w.id`, listId);
    return { topics, works: rows.map((w) => ({ ...w, tags: JSON.parse(w.tags) as string[], epSeen: JSON.parse(w.epSeen) as number[] })) };
  }

  /* ---------- conta ---------- */

  const attempts = new Map<string, { count: number; until: number }>();
  function limit(req: Request) {
    const key = req.ip ?? '';
    const now = Date.now();
    const a = attempts.get(key);
    if (!a || a.until < now) attempts.set(key, { count: 1, until: now + 10 * 60_000 });
    else if (++a.count > 30) throw new HttpError(429, 'Muitas tentativas. Espere alguns minutos.');
  }

  app.post('/api/auth/register', async (req, res) => {
    limit(req);
    const name = text(req.body.name, 'nome', 60);
    const email = validEmail(req.body.email);
    const password = newPassword(req.body.password);
    const word = secretWord(req.body.word);
    if (word === password.trim().toLowerCase()) throw new HttpError(400, 'A palavra secreta precisa ser diferente da senha.');
    if (await one('SELECT 1 FROM users WHERE email = $1', email)) throw new HttpError(409, 'Esse e-mail já tem conta. Use "Entrar".');
    const { hash, salt } = hashPassword(password);
    const id = await insert('INSERT INTO users (name, email, pass_hash, salt) VALUES ($1, $2, $3, $4)', name, email, hash, salt);
    await setWord(id, word);
    await startSession(db, res, id);
    res.status(201).json({ id, name, email });
  });

  app.post('/api/auth/login', async (req, res) => {
    limit(req);
    const email = text(req.body.email, 'e-mail', 200).toLowerCase();
    const u = await one<{ id: number; name: string; pass_hash: string; salt: string }>('SELECT * FROM users WHERE email = $1', email);
    if (!u || !checkPassword(String(req.body.password ?? ''), u.salt, u.pass_hash))
      throw new HttpError(401, 'E-mail ou senha incorretos.');
    await startSession(db, res, u.id);
    res.json({ id: u.id, name: u.name, email });
  });

  app.post('/api/auth/logout', async (req, res) => {
    await endSession(db, req, res);
    res.status(204).end();
  });

  app.get('/api/me', async (req, res) => {
    res.json(await currentUser(db, req));
  });

  /* ---------- senha ---------- */

  async function setWord(userId: number, word: string) {
    const { hash, salt } = hashPassword(word);
    await run('UPDATE users SET word_hash = $1, word_salt = $2 WHERE id = $3', hash, salt, userId);
  }

  async function setPassword(userId: number, password: string) {
    const { hash, salt } = hashPassword(password);
    await run('UPDATE users SET pass_hash = $1, salt = $2 WHERE id = $3', hash, salt, userId);
    await run('DELETE FROM sessions WHERE user_id = $1', userId); // encerra os outros aparelhos
  }

  // erros contados por conta: trocar de IP não ajuda a adivinhar a palavra de alguém
  const wrongWords = new Map<string, { count: number; until: number }>();
  const nobody = hashPassword('ninguem');

  app.post('/api/auth/reset', async (req, res) => {
    limit(req);
    const email = validEmail(req.body.email);
    const password = newPassword(req.body.password);
    let wrong = wrongWords.get(email);
    if (!wrong || wrong.until < Date.now()) wrongWords.set(email, (wrong = { count: 0, until: Date.now() + 60 * 60_000 }));
    if (wrong.count >= 5) throw new HttpError(429, 'Muitas tentativas erradas. Espere uma hora.');
    const u = await one<{ id: number; word_hash: string | null; word_salt: string | null }>(
      'SELECT id, word_hash, word_salt FROM users WHERE email = $1', email);
    // confere mesmo sem conta, para o tempo de resposta não revelar quem está cadastrado
    const typed = String(req.body.word ?? '').trim().toLowerCase();
    const right = checkPassword(typed, u?.word_salt ?? nobody.salt, u?.word_hash ?? nobody.hash);
    if (!u?.word_hash || !right) {
      wrong.count++;
      throw new HttpError(400, 'E-mail ou palavra secreta incorretos.');
    }
    await setPassword(u.id, password);
    res.status(204).end();
  });

  /* ---------- conta ---------- */

  app.get('/api/me/stats', async (req, res) => {
    const me = await user(req);
    res.json(await one(
      `SELECT (SELECT COUNT(*) FROM lists WHERE user_id = $1)::int AS lists,
              (SELECT word_hash IS NOT NULL FROM users WHERE id = $1) AS "hasWord",
              COUNT(w.id)::int AS total,
              (COUNT(w.id) FILTER (WHERE w.status = 'done'))::int AS done
       FROM works w JOIN topics t ON t.id = w.topic_id JOIN lists l ON l.id = t.list_id
       WHERE l.user_id = $1 AND NOT EXISTS (SELECT 1 FROM works c WHERE c.parent_id = w.id)`, me.id));
  });

  app.patch('/api/me', async (req, res) => {
    const me = await user(req);
    const name = text(req.body.name, 'nome', 60);
    const email = validEmail(req.body.email);
    if (email !== me.email) {
      limit(req);
      const u = (await one<{ pass_hash: string; salt: string }>('SELECT pass_hash, salt FROM users WHERE id = $1', me.id))!;
      if (!checkPassword(String(req.body.password ?? ''), u.salt, u.pass_hash))
        throw new HttpError(403, 'Para trocar o e-mail, confirme sua senha atual.');
      if (await one('SELECT 1 FROM users WHERE email = $1', email)) throw new HttpError(409, 'Esse e-mail já está em uso.');
    }
    await run('UPDATE users SET name = $1, email = $2 WHERE id = $3', name, email, me.id);
    res.json({ id: me.id, name, email });
  });

  app.get('/api/me/theme', async (req, res) => {
    const me = await user(req);
    const { theme } = (await one<{ theme: string }>('SELECT theme FROM users WHERE id = $1', me.id))!;
    res.json({ color: '', image: '', strength: 35, ...JSON.parse(theme) });
  });

  app.put('/api/me/theme', async (req, res) => {
    const me = await user(req);
    const color = String(req.body.color ?? '');
    if (color && !/^#[0-9a-f]{6}$/i.test(color)) throw new HttpError(400, 'Cor inválida.');
    const image = text(req.body.image, 'imagem de fundo', 950_000, false);
    if (image && !/^(https?:\/\/|\/capas\/|data:image\/(jpeg|png|webp);base64,[a-z0-9+/=]+$)/i.test(image))
      throw new HttpError(400, 'A imagem de fundo precisa ser um arquivo de imagem ou um link http.');
    const strength = Math.min(100, Math.max(10, Math.round(Number(req.body.strength)) || 35));
    await run('UPDATE users SET theme = $1 WHERE id = $2', JSON.stringify({ color, image, strength }), me.id);
    res.status(204).end();
  });

  app.post('/api/me/word', async (req, res) => {
    limit(req);
    const me = await user(req);
    const word = secretWord(req.body.word);
    const u = (await one<{ pass_hash: string; salt: string }>('SELECT pass_hash, salt FROM users WHERE id = $1', me.id))!;
    if (!checkPassword(String(req.body.password ?? ''), u.salt, u.pass_hash)) throw new HttpError(403, 'A senha atual está incorreta.');
    await setWord(me.id, word);
    res.status(204).end();
  });

  app.post('/api/me/password', async (req, res) => {
    limit(req);
    const me = await user(req);
    const next = newPassword(req.body.next);
    const u = (await one<{ pass_hash: string; salt: string }>('SELECT pass_hash, salt FROM users WHERE id = $1', me.id))!;
    if (!checkPassword(String(req.body.current ?? ''), u.salt, u.pass_hash)) throw new HttpError(403, 'A senha atual está incorreta.');
    await setPassword(me.id, next);
    await startSession(db, res, me.id); // este aparelho continua conectado
    res.status(204).end();
  });

  /* ---------- lista secreta ---------- */

  // o conteúdo chega já cifrado pelo navegador; o servidor só guarda, e chave de API não alcança
  app.get('/api/me/vault', async (req, res) => {
    const me = await webUser(req);
    const found = await one<{ version: number; header: string; data: string }>(
      'SELECT version, header, data FROM vaults WHERE user_id = $1', me.id);
    res.json(found ? { ...found, header: JSON.parse(found.header) } : null);
  });

  app.put('/api/me/vault', async (req, res) => {
    const me = await webUser(req);
    const version = Number(req.body.version);
    const header = JSON.stringify(req.body.header ?? null);
    const data = String(req.body.data ?? '');
    if (!Number.isInteger(version) || version < 0 || header.length > 2000 || !/^[a-z0-9+/=]{16}\.[a-z0-9+/=]+$/i.test(data))
      throw new HttpError(400, 'Conteúdo da lista secreta inválido.');
    if (data.length > 5_000_000) throw new HttpError(400, 'A lista secreta ficou grande demais.');
    // a versão impede que um aparelho desatualizado apague o que outro gravou
    const saved = version === 0
      ? await one('INSERT INTO vaults (user_id, header, data) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING version', me.id, header, data)
      : await one('UPDATE vaults SET header = $1, data = $2, version = version + 1 WHERE user_id = $3 AND version = $4 RETURNING version', header, data, me.id, version);
    if (!saved) throw new HttpError(409, 'A lista secreta mudou em outra aba ou aparelho. Tranque e abra de novo.');
    res.json(saved);
  });

  app.delete('/api/me/vault', async (req, res) => {
    limit(req);
    const me = await webUser(req);
    const u = (await one<{ pass_hash: string; salt: string }>('SELECT pass_hash, salt FROM users WHERE id = $1', me.id))!;
    if (!checkPassword(String(req.body.password ?? ''), u.salt, u.pass_hash)) throw new HttpError(403, 'A senha da conta está incorreta.');
    await run('DELETE FROM vaults WHERE user_id = $1', me.id);
    res.status(204).end();
  });

  /* ---------- chaves de API ---------- */

  // criar e apagar chaves só pelo navegador: uma chave não cria outras chaves
  async function webUser(req: Request) {
    const u = await sessionUser(db, req);
    if (!u) throw new HttpError(401, 'Entre na sua conta para continuar.');
    return u;
  }

  app.get('/api/me/tokens', async (req, res) => {
    const me = await webUser(req);
    res.json(await all(
      'SELECT id, name, created_at::float8 AS "createdAt", last_used::float8 AS "lastUsed" FROM api_tokens WHERE user_id = $1 ORDER BY id', me.id));
  });

  app.post('/api/me/tokens', async (req, res) => {
    const me = await webUser(req);
    const name = text(req.body.name, 'nome da chave', 40);
    if ((await one<{ n: number }>('SELECT COUNT(*)::int AS n FROM api_tokens WHERE user_id = $1', me.id))!.n >= 10)
      throw new HttpError(400, 'Você já tem 10 chaves. Apague alguma antes de criar outra.');
    const token = API_TOKEN_PREFIX + randomBytes(24).toString('hex');
    const id = await insert('INSERT INTO api_tokens (user_id, name, token_hash, created_at) VALUES ($1, $2, $3, $4)', me.id, name, sha(token), Date.now());
    // a chave só aparece agora; no banco fica apenas o resumo
    res.status(201).json({ id, name, token });
  });

  app.delete('/api/me/tokens/:id', async (req, res) => {
    const me = await webUser(req);
    await run('DELETE FROM api_tokens WHERE id = $1 AND user_id = $2', toId(req.params.id), me.id);
    res.status(204).end();
  });

  app.get('/api/openapi.json', (req, res) => {
    res.json(openapi(`${req.protocol}://${req.get('host')}`));
  });

  /** Atalho para IAs e scripts: tudo pelo nome, sem precisar de ids. Cria lista e tópico se faltarem. */
  app.post('/api/works', async (req, res) => {
    const me = await user(req);
    const listName = text(req.body.list, 'lista', 80);
    const topicName = text(req.body.topic ?? 'Geral', 'tópico', 60);
    const title = text(req.body.title, 'título', 200);
    const parentTitle = text(req.body.parent, 'parent', 200, false);
    const fields = workFields(req.body);
    delete fields.title;
    const placed = await db.tx(async (q) => {
      const find = async <T>(sql: string, args: Param[]) => (await q.query<T>(sql, args))[0];
      const make = async (sql: string, args: Param[]) => (await q.query<{ id: number }>(sql + ' RETURNING id', args))[0].id;
      let list = await find<{ id: number; title: string }>('SELECT id, title FROM lists WHERE user_id = $1 AND lower(title) = lower($2) ORDER BY id LIMIT 1', [me.id, listName]);
      const newList = !list;
      list ??= { id: await make('INSERT INTO lists (user_id, title) VALUES ($1, $2)', [me.id, listName]), title: listName };
      let topic = await find<{ id: number; name: string }>('SELECT id, name FROM topics WHERE list_id = $1 AND lower(name) = lower($2) ORDER BY id LIMIT 1', [list.id, topicName]);
      const newTopic = !topic;
      topic ??= { id: await make('INSERT INTO topics (list_id, name) VALUES ($1, $2)', [list.id, topicName]), name: topicName };
      let parentId: number | null = null;
      if (parentTitle) {
        parentId = (await find<{ id: number }>('SELECT id FROM works WHERE topic_id = $1 AND lower(title) = lower($2) ORDER BY id LIMIT 1', [topic.id, parentTitle]))?.id ?? null;
        if (!parentId) throw new HttpError(400, `Não achei "${parentTitle}" no tópico "${topic.name}" para ser o conjunto. Adicione-o antes.`);
      }
      const existing = await find<{ id: number }>(
        'SELECT id FROM works WHERE topic_id = $1 AND parent_id IS NOT DISTINCT FROM $2::int AND lower(title) = lower($3) ORDER BY id LIMIT 1', [topic.id, parentId, title]);
      let id: number;
      if (existing) {
        id = existing.id;
        if ('status' in fields && fields.status !== 'doing') await q.query("UPDATE works SET ep_seen = '[]' WHERE id = $1", [id]);
        const cols = Object.keys(fields);
        if (cols.length) await q.query(`UPDATE works SET ${cols.map((c, i) => `${c} = $${i + 1}`).join()} WHERE id = $${cols.length + 1}`, [...Object.values(fields), id]);
      } else {
        const all = { ...fields, title, topic_id: topic.id, parent_id: parentId };
        const cols = Object.keys(all);
        id = await make(`INSERT INTO works (${cols.join()}) VALUES (${cols.map((_, i) => `$${i + 1}`).join()})`, Object.values(all));
      }
      return { id, existed: !!existing, list: { id: list.id, title: list.title, created: newList }, topic: { id: topic.id, name: topic.name, created: newTopic } };
    });
    res.status(placed.existed ? 200 : 201).json(placed);
  });

  /* ---------- exportar ---------- */

  const capasDirs = [...(distDir ? [join(distDir, 'capas')] : []), join(import.meta.dirname, '..', 'public', 'capas')];

  async function exportable(req: Request) {
    const list = await ownList(req, req.params.id);
    const me = await user(req);
    const content = await listContent(list.id);
    return { title: list.title, owner: me.name, topics: content.topics, works: content.works as Work[] };
  }
  const fileName = (title: string) => title.replace(/[^\p{L}\p{N} _-]+/gu, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'lista';

  app.get('/api/lists/:id/export.json', async (req, res) => {
    const data = await exportable(req);
    res.attachment(`${fileName(data.title)}.json`).type('application/json').send(JSON.stringify(exportJson(data), null, 2));
  });

  app.get('/api/lists/:id/export.docx', async (req, res) => {
    const data = await exportable(req);
    res.attachment(`${fileName(data.title)}.docx`)
      .type('application/vnd.openxmlformats-officedocument.wordprocessingml.document')
      .send(await exportDocx(data, capasDirs));
  });

  /* ---------- listas e tópicos ---------- */

  app.get('/api/lists', async (req, res) => {
    const me = await user(req);
    res.json(await all(
      `SELECT l.id, l.title, l.share_token AS "shareToken", l.is_public AS "isPublic",
              (SELECT COUNT(*) FROM works w JOIN topics t ON t.id = w.topic_id WHERE t.list_id = l.id AND w.parent_id IS NULL)::int AS works,
              s.total, s.done,
              ARRAY(SELECT w.image_url FROM works w JOIN topics t ON t.id = w.topic_id
                    WHERE t.list_id = l.id AND w.parent_id IS NULL AND w.image_url <> '' ORDER BY w.position, w.id LIMIT 6) AS covers
       FROM lists l
       CROSS JOIN LATERAL (
         SELECT COUNT(*)::int AS total, (COUNT(*) FILTER (WHERE w.status = 'done'))::int AS done
         FROM works w JOIN topics t ON t.id = w.topic_id
         WHERE t.list_id = l.id AND NOT EXISTS (SELECT 1 FROM works c WHERE c.parent_id = w.id)) s
       WHERE l.user_id = $1 ORDER BY l.id`, me.id));
  });

  app.post('/api/lists', async (req, res) => {
    const me = await user(req);
    const id = await insert('INSERT INTO lists (user_id, title) VALUES ($1, $2)', me.id, text(req.body.title, 'nome da lista', 80));
    res.status(201).json({ id });
  });

  app.get('/api/lists/:id', async (req, res) => {
    const list = await ownList(req, req.params.id);
    res.json({ id: list.id, title: list.title, shareToken: list.share_token, isPublic: list.is_public, ...(await listContent(list.id)) });
  });

  app.patch('/api/lists/:id', async (req, res) => {
    const list = await ownList(req, req.params.id);
    if ('title' in req.body) await run('UPDATE lists SET title = $1 WHERE id = $2', text(req.body.title, 'nome da lista', 80), list.id);
    if ('isPublic' in req.body) await run('UPDATE lists SET is_public = $1 WHERE id = $2', req.body.isPublic === true, list.id);
    res.status(204).end();
  });

  app.delete('/api/lists/:id', async (req, res) => {
    const list = await ownList(req, req.params.id);
    await run('DELETE FROM lists WHERE id = $1', list.id);
    res.status(204).end();
  });

  app.post('/api/lists/:id/share', async (req, res) => {
    const list = await ownList(req, req.params.id);
    const token = list.share_token ?? randomBytes(12).toString('hex');
    await run('UPDATE lists SET share_token = $1 WHERE id = $2', token, list.id);
    res.json({ shareToken: token });
  });

  app.delete('/api/lists/:id/share', async (req, res) => {
    const list = await ownList(req, req.params.id);
    await run('UPDATE lists SET share_token = NULL WHERE id = $1', list.id);
    res.status(204).end();
  });

  app.post('/api/lists/:id/topics', async (req, res) => {
    const list = await ownList(req, req.params.id);
    const id = await insert('INSERT INTO topics (list_id, name) VALUES ($1, $2)', list.id, text(req.body.name, 'nome do tópico', 60));
    res.status(201).json({ id });
  });

  app.patch('/api/topics/:id', async (req, res) => {
    const topic = await ownTopic(req, req.params.id);
    await run('UPDATE topics SET name = $1 WHERE id = $2', text(req.body.name, 'nome do tópico', 60), topic.id);
    res.status(204).end();
  });

  app.delete('/api/topics/:id', async (req, res) => {
    const topic = await ownTopic(req, req.params.id);
    await run('DELETE FROM topics WHERE id = $1', topic.id);
    res.status(204).end();
  });

  /** Renomeia um grupo; com o nome novo vazio, as obras ficam sem grupo. */
  app.post('/api/topics/:id/sections', async (req, res) => {
    const topic = await ownTopic(req, req.params.id);
    const parentId = req.body.parentId == null ? null : toId(req.body.parentId);
    const from = text(req.body.from, 'grupo', 60);
    const to = text(req.body.to, 'grupo', 60, false);
    await run('UPDATE works SET section = $1 WHERE topic_id = $2 AND parent_id IS NOT DISTINCT FROM $3::int AND section = $4',
      to, topic.id, parentId, from);
    res.status(204).end();
  });

  /** Grava a ordem arrastada entre obras irmãs; a arrastada pode ter mudado de grupo. */
  app.post('/api/topics/:id/order', async (req, res) => {
    const topic = await ownTopic(req, req.params.id);
    const parentId = req.body.parentId == null ? null : toId(req.body.parentId);
    const ids = Array.isArray(req.body.ids) ? req.body.ids.map(toId) : [];
    const moved = toId(req.body.id);
    const section = text(req.body.section, 'grupo', 60, false);
    await db.tx(async (q) => {
      // só as obras deste tópico e deste conjunto mudam, mesmo que venham outros ids
      await q.query(
        `UPDATE works SET position = x.n::int FROM jsonb_array_elements_text($1::jsonb) WITH ORDINALITY AS x(id, n)
         WHERE works.id = x.id::int AND works.topic_id = $2 AND works.parent_id IS NOT DISTINCT FROM $3::int`,
        [JSON.stringify(ids), topic.id, parentId]);
      if (moved) await q.query('UPDATE works SET section = $1 WHERE id = $2 AND topic_id = $3 AND parent_id IS NOT DISTINCT FROM $4::int',
        [section, moved, topic.id, parentId]);
    });
    res.status(204).end();
  });

  /* ---------- obras ---------- */

  app.post('/api/topics/:id/works', async (req, res) => {
    const topic = await ownTopic(req, req.params.id);
    const parentId = req.body.parentId == null ? null : toId(req.body.parentId);
    if (parentId !== null && !(await one('SELECT 1 FROM works WHERE id = $1 AND topic_id = $2', parentId, topic.id)))
      throw new HttpError(400, 'O conjunto escolhido não pertence a este tópico.');
    const fields = { ...workFields({ ...req.body, title: req.body.title }), topic_id: topic.id, parent_id: parentId };
    const cols = Object.keys(fields);
    const id = await insert(`INSERT INTO works (${cols.join()}) VALUES (${cols.map((_, i) => `$${i + 1}`).join()})`, ...Object.values(fields));
    res.status(201).json({ id });
  });

  app.patch('/api/works/:id', async (req, res) => {
    const work = await ownWork(req, req.params.id);
    const fields = workFields(req.body);
    const cols = Object.keys(fields); // nomes vêm de workFields, nunca do cliente
    if ('status' in fields && fields.status !== 'doing') await run("UPDATE works SET ep_seen = '[]' WHERE id = $1", work.id);
    if (cols.length)
      await run(`UPDATE works SET ${cols.map((c, i) => `${c} = $${i + 1}`).join()} WHERE id = $${cols.length + 1}`, ...Object.values(fields), work.id);
    res.status(204).end();
  });

  /** Marca a obra e tudo o que está dentro dela. */
  app.post('/api/works/:id/mark', async (req, res) => {
    const work = await ownWork(req, req.params.id);
    const { status } = workFields({ status: req.body.status });
    await run(
      `WITH RECURSIVE tree(id) AS (SELECT $1::int UNION ALL SELECT w.id FROM works w JOIN tree ON w.parent_id = tree.id)
       UPDATE works SET status = $2, ep_seen = CASE WHEN $2 = 'doing' THEN ep_seen ELSE '[]' END WHERE id IN (SELECT id FROM tree)`, work.id, status);
    res.status(204).end();
  });

  app.post('/api/works/:id/episode', async (req, res) => {
    const work = await ownWork(req, req.params.id);
    const n = Number(req.body.n);
    await db.tx(async (q) => {
      // trava a linha: cliques seguidos não podem se sobrescrever
      const [w] = await q.query<{ ep_first: number | null; ep_last: number | null; ep_seen: string; status: string }>(
        'SELECT ep_first, ep_last, ep_seen, status FROM works WHERE id = $1 FOR UPDATE', [work.id]);
      if (w.ep_first === null || w.ep_last === null || !Number.isInteger(n) || n < w.ep_first || n > w.ep_last)
        throw new HttpError(400, 'Esse episódio não existe nesta obra.');
      const total = w.ep_last - w.ep_first + 1;
      const seen = new Set<number>(
        w.status === 'done' ? Array.from({ length: total }, (_, i) => w.ep_first! + i) : (JSON.parse(w.ep_seen) as number[]));
      if (req.body.seen === true) seen.add(n);
      else seen.delete(n);
      const inRange = [...seen].filter((e) => e >= w.ep_first! && e <= w.ep_last!).sort((a, b) => a - b);
      const status = inRange.length === total ? 'done' : inRange.length ? 'doing' : w.status === 'want' ? 'want' : 'none';
      await q.query('UPDATE works SET ep_seen = $1, status = $2 WHERE id = $3',
        [JSON.stringify(status === 'done' ? [] : inRange), status, work.id]);
    });
    res.status(204).end();
  });

  /** Mostra ou esconde os episódios da obra e de tudo o que está dentro dela. */
  app.post('/api/works/:id/show-episodes', async (req, res) => {
    const work = await ownWork(req, req.params.id);
    await run(
      `WITH RECURSIVE tree(id) AS (SELECT $1::int UNION ALL SELECT w.id FROM works w JOIN tree ON w.parent_id = tree.id)
       UPDATE works SET show_eps = $2::boolean WHERE id IN (SELECT id FROM tree)`, work.id, req.body.show === true);
    res.status(204).end();
  });

  /** A obra e tudo o que está dentro dela; pais antes dos filhos. */
  async function subtree(work: { id: number; topic_id: number }) {
    const listId = (await one<{ list_id: number }>('SELECT list_id FROM topics WHERE id = $1', work.topic_id))!.list_id;
    const { works } = await listContent(listId);
    const root = works.find((w) => w.id === work.id)!;
    const inside = new Set([root.id]);
    // repete porque uma obra movida pode ter id menor que o do conjunto que a recebeu
    for (let size = 0; size < inside.size; ) {
      size = inside.size;
      for (const w of works) if (w.parentId !== null && inside.has(w.parentId)) inside.add(w.id);
    }
    return { root, works: works.filter((w) => inside.has(w.id)) };
  }

  /** Destino de uma cópia ou mudança; sem tópico no pedido, fica onde está. */
  async function placement(req: Request, root: { topicId: number; parentId: number | null; section: string }) {
    if (req.body?.topicId == null) return { topicId: root.topicId, parentId: root.parentId, section: root.section, audio: null };
    const topic = await ownTopic(req, req.body.topicId);
    const parentId = req.body.parentId == null ? null : toId(req.body.parentId);
    let audio: string | null = null;
    if (parentId !== null) {
      const parent = await one<{ tags: string }>('SELECT tags FROM works WHERE id = $1 AND topic_id = $2', parentId, topic.id);
      if (!parent) throw new HttpError(400, 'O conjunto escolhido não pertence a este tópico.');
      const found = (JSON.parse(parent.tags) as string[]).filter((t) => AUDIO.test(t));
      if (found.length === 1) audio = found[0];
    }
    return { topicId: topic.id, parentId, section: text(req.body.section, 'grupo', 60, false), audio };
  }

  /** Dentro de um conjunto dublado ou legendado, a tag de áudio acompanha o conjunto. */
  const withAudio = (tags: string[], audio: string | null, isRoot: boolean) =>
    audio && (isRoot || tags.some((t) => AUDIO.test(t))) ? [...tags.filter((t) => !AUDIO.test(t)), audio] : tags;

  type Subtree = Awaited<ReturnType<typeof subtree>>;

  /** Grava uma cópia sem marcações nem favoritos (e privada) no destino; devolve o id da raiz. */
  const copyWork = ({ root, works }: Subtree, to: Awaited<ReturnType<typeof placement>>) =>
    db.tx(async (q) => {
      // o pai da raiz é de fora da cópia: entra vazio e é ligado em seguida
      const ids = await insertWorks(q, works.map((w) => ({
        ...w, key: w.id, parentKey: w.id === root.id ? null : w.parentId, topicId: to.topicId,
        section: w.id === root.id ? to.section : w.section, tags: withAudio(w.tags, to.audio, w.id === root.id),
        status: 'none', epSeen: [], fav: false,
      })));
      const copy = ids.get(root.id)!;
      await q.query('UPDATE works SET parent_id = $1 WHERE id = $2', [to.parentId, copy]);
      return copy;
    });

  /** Copia a obra, com o que está dentro, sem as marcações. */
  app.post('/api/works/:id/duplicate', async (req, res) => {
    const source = await subtree(await ownWork(req, req.params.id));
    res.status(201).json({ id: await copyWork(source, await placement(req, source.root)) });
  });

  app.post('/api/works/:id/move', async (req, res) => {
    const { root, works } = await subtree(await ownWork(req, req.params.id));
    const to = await placement(req, root);
    if (works.some((w) => w.id === to.parentId)) throw new HttpError(400, 'Não dá para colocar uma obra dentro dela mesma.');
    await db.tx(async (q) => {
      for (const w of works)
        await q.query('UPDATE works SET topic_id = $1, tags = $2 WHERE id = $3',
          [to.topicId, JSON.stringify(withAudio(w.tags, to.audio, w.id === root.id)), w.id]);
      await q.query('UPDATE works SET parent_id = $1, section = $2, position = NULL WHERE id = $3', [to.parentId, to.section, root.id]);
    });
    res.json({ id: root.id });
  });

  app.delete('/api/works/:id', async (req, res) => {
    const work = await ownWork(req, req.params.id);
    await run('DELETE FROM works WHERE id = $1', work.id);
    res.status(204).end();
  });

  /* ---------- obras públicas ---------- */

  /** O que outras pessoas deixaram público; nada de e-mail, marcações ou favoritos de quem publicou. */
  app.get('/api/public', async (req, res) => {
    const me = await user(req);
    const term = text(req.query.q, 'busca', 100, false).replace(/[\\%_]/g, '\\$&');
    const rows = await all<{ tags: string }>(
      `SELECT w.id, w.title, w.year, w.image_url AS "imageUrl", w.synopsis, w.tags, t.name AS topic, u.name AS owner,
              ARRAY(SELECT c.title FROM works c WHERE c.parent_id = w.id ORDER BY c.position, c.id) AS inside
       FROM works w JOIN topics t ON t.id = w.topic_id JOIN lists l ON l.id = t.list_id JOIN users u ON u.id = l.user_id
       WHERE w.is_public AND l.user_id <> $1 AND w.title ILIKE $2
       ORDER BY w.id DESC LIMIT 60`, me.id, `%${term}%`);
    res.json(rows.map((w) => ({ ...w, tags: JSON.parse(w.tags) as string[] })));
  });

  app.post('/api/public/:id/copy', async (req, res) => {
    await user(req);
    const work = await one<{ id: number; topic_id: number }>(
      'SELECT id, topic_id FROM works WHERE id = $1 AND is_public', toId(req.params.id));
    if (!work) throw new HttpError(404, 'Essa obra não está mais pública.');
    // sem destino o padrão seria o lugar de origem, que é de outra pessoa
    if (req.body?.topicId == null) throw new HttpError(400, 'Escolha onde guardar a obra.');
    const source = await subtree(work);
    res.status(201).json({ id: await copyWork(source, await placement(req, source.root)) });
  });

  /** Listas públicas de outras pessoas; a busca é pelo nome da lista. */
  app.get('/api/public-lists', async (req, res) => {
    const me = await user(req);
    const term = text(req.query.q, 'busca', 100, false).replace(/[\\%_]/g, '\\$&');
    res.json(await all(
      `SELECT l.id, l.title, u.name AS owner,
              (SELECT COUNT(*) FROM works w JOIN topics t ON t.id = w.topic_id WHERE t.list_id = l.id AND w.parent_id IS NULL)::int AS works,
              ARRAY(SELECT w.image_url FROM works w JOIN topics t ON t.id = w.topic_id
                    WHERE t.list_id = l.id AND w.parent_id IS NULL AND w.image_url <> '' ORDER BY w.position, w.id LIMIT 6) AS covers
       FROM lists l JOIN users u ON u.id = l.user_id
       WHERE l.is_public AND l.user_id <> $1 AND l.title ILIKE $2
       ORDER BY l.id DESC LIMIT 30`, me.id, `%${term}%`));
  });

  async function publicList(req: Request) {
    await user(req);
    const list = await one<{ id: number; title: string; owner: string }>(
      'SELECT l.id, l.title, u.name AS owner FROM lists l JOIN users u ON u.id = l.user_id WHERE l.id = $1 AND l.is_public',
      toId(req.params.id));
    if (!list) throw new HttpError(404, 'Essa lista não está mais pública.');
    return list;
  }

  app.get('/api/public-lists/:id', async (req, res) => {
    const list = await publicList(req);
    const { topics, works } = await listContent(list.id);
    // diferente do link de compartilhamento, aqui as marcações de quem publicou não aparecem
    res.json({ ...list, shareToken: null, topics, works: works.map((w) => ({ ...w, status: 'none', epSeen: [], fav: false })) });
  });

  /* ---------- compartilhamento ---------- */

  async function shared(token: string) {
    const list = await one<{ id: number; title: string; owner: string }>(
      'SELECT l.id, l.title, u.name AS owner FROM lists l JOIN users u ON u.id = l.user_id WHERE l.share_token = $1', token);
    if (!list) throw new HttpError(404, 'Este link não existe mais. Peça um novo a quem compartilhou.');
    return list;
  }

  app.get('/api/shared/:token', async (req, res) => {
    const list = await shared(req.params.token);
    res.json({ ...list, shareToken: null, ...(await listContent(list.id)) });
  });

  async function copyList(userId: number, sourceId: number, title: string, keepProgress: boolean) {
    const { topics, works } = await listContent(sourceId);
    return db.tx(async (q) => {
      const newId = async (sql: string, args: Param[]) => (await q.query<{ id: number }>(sql + ' RETURNING id', args))[0].id;
      const listId = await newId('INSERT INTO lists (user_id, title) VALUES ($1, $2)', [userId, title]);
      const topicIds = new Map<number, number>();
      for (const t of topics) topicIds.set(t.id, await newId('INSERT INTO topics (list_id, name) VALUES ($1, $2)', [listId, t.name]));
      await insertWorks(q, works.map((w) => ({
        ...w, key: w.id, parentKey: w.parentId, topicId: topicIds.get(w.topicId)!,
        ...(keepProgress ? {} : { status: 'none', epSeen: [], fav: false }),
      })));
      return listId;
    });
  }

  // A cópia de outra pessoa leva as obras sem marcações nem favoritos.
  app.post('/api/shared/:token/copy', async (req, res) => {
    const me = await user(req);
    const source = await shared(req.params.token);
    res.status(201).json({ id: await copyList(me.id, source.id, source.title, false) });
  });

  app.post('/api/public-lists/:id/copy', async (req, res) => {
    const me = await user(req);
    const source = await publicList(req);
    res.status(201).json({ id: await copyList(me.id, source.id, source.title, false) });
  });

  app.post('/api/lists/:id/duplicate', async (req, res) => {
    const me = await user(req);
    const list = await ownList(req, req.params.id);
    res.status(201).json({ id: await copyList(me.id, list.id, `${list.title.slice(0, 72)} (cópia)`, true) });
  });

  /** Leva o tópico, com todas as obras, para outra lista (existente ou nova). */
  app.post('/api/topics/:id/move', async (req, res) => {
    const me = await user(req);
    const topic = await ownTopic(req, req.params.id);
    let listId: number;
    if (req.body.listId != null) listId = (await ownList(req, req.body.listId)).id;
    else listId = await insert('INSERT INTO lists (user_id, title) VALUES ($1, $2)', me.id, text(req.body.title, 'nome da lista', 80));
    await run('UPDATE topics SET list_id = $1 WHERE id = $2', listId, topic.id);
    res.json({ listId });
  });

  /** Para quando colam o link de uma página no lugar do link da foto. */
  app.get('/api/image-from-page', async (req, res) => {
    await user(req);
    res.json({ imageUrl: await findImage(text(req.query.url, 'link da foto', 1000)) });
  });

  app.use('/api', () => {
    throw new HttpError(404, 'Rota não encontrada.');
  });

  if (distDir && existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('/{*path}', (_req, res) => res.sendFile(join(distDir, 'index.html')));
  }

  app.use((err: Error & { status?: number; code?: string }, _req: Request, res: Response, _next: NextFunction) => {
    // dois cadastros ao mesmo tempo com o mesmo e-mail
    if (err.code === '23505') return void res.status(409).json({ error: 'Esse registro já existe. Recarregue a página.' });
    const status = err.status ?? 500;
    if (status >= 500) console.error(err);
    res.status(status).json({ error: status >= 500 ? 'O servidor falhou. Tente de novo.' : err.message });
  });

  return app;
}
