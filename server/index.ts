import { join } from 'node:path';
import { createApp } from './app.ts';
import { openDb } from './db.ts';

const root = join(import.meta.dirname, '..');
const port = Number(process.env.PORT ?? 3333);
const url = process.env.DATABASE_URL;

// no servidor, o banco embutido seria apagado a cada reinício: melhor nem subir
if (process.env.NODE_ENV === 'production' && !url) throw new Error('Defina a variável DATABASE_URL.');

const db = await openDb({ url, dir: process.env.PG_DIR ?? join(root, 'data', 'pg') });

createApp(db, join(root, 'dist')).listen(port, () =>
  console.log(`API em http://localhost:${port} (banco ${url ? 'remoto' : 'local'})`));
