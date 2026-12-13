/**
 * Leva o banco antigo (data/estante.db) para o Postgres do DATABASE_URL: contas, listas e obras.
 *   npm run migrar
 */
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { insertWorks, openDb, type Db } from './db.ts';

export async function migrate(file: string, db: Db) {
  const old = new DatabaseSync(file, { readOnly: true });
  const all = <T>(sql: string) => old.prepare(sql).all() as T[];
  const users = all<{ id: number; name: string; email: string; pass_hash: string; salt: string }>('SELECT * FROM users');
  const lists = all<{ id: number; user_id: number; title: string; share_token: string | null }>('SELECT * FROM lists ORDER BY id');
  const topics = all<{ id: number; list_id: number; name: string }>('SELECT * FROM topics ORDER BY id');
  const works = all<{
    id: number; topic_id: number; parent_id: number | null; section: string; title: string; year: number | null;
    image_url: string; synopsis: string; status: string; tags: string;
  }>('SELECT * FROM works ORDER BY id');
  old.close();

  if ((await db.query('SELECT 1 FROM users LIMIT 1')).length)
    throw new Error('O banco de destino já tem contas. Nada foi alterado.');

  await db.tx(async (q) => {
    const newId = async (sql: string, args: (string | number | null)[]) => (await q.query<{ id: number }>(sql + ' RETURNING id', args))[0].id;
    const userIds = new Map<number, number>();
    const listIds = new Map<number, number>();
    const topicIds = new Map<number, number>();
    for (const u of users)
      userIds.set(u.id, await newId('INSERT INTO users (name, email, pass_hash, salt) VALUES ($1, $2, $3, $4)', [u.name, u.email, u.pass_hash, u.salt]));
    for (const l of lists)
      listIds.set(l.id, await newId('INSERT INTO lists (user_id, title, share_token) VALUES ($1, $2, $3)', [userIds.get(l.user_id)!, l.title, l.share_token]));
    for (const t of topics)
      topicIds.set(t.id, await newId('INSERT INTO topics (list_id, name) VALUES ($1, $2)', [listIds.get(t.list_id)!, t.name]));
    await insertWorks(q, works.map((w) => ({
      key: w.id, parentKey: w.parent_id, topicId: topicIds.get(w.topic_id)!, section: w.section, title: w.title,
      year: w.year, imageUrl: w.image_url, synopsis: w.synopsis, status: w.status, tags: JSON.parse(w.tags),
    })));
  });
  return { contas: users.length, listas: lists.length, obras: works.length };
}

if (import.meta.main) {
  const root = join(import.meta.dirname, '..');
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('Falta o DATABASE_URL no arquivo .env (o endereço do seu banco no Neon).');
    process.exit(1);
  }
  try {
    const db = await openDb({ url });
    console.log('Migrado:', await migrate(join(root, 'data', 'estante.db'), db));
    await db.close();
  } catch (e) {
    console.error((e as Error).message);
    process.exit(1);
  }
}
