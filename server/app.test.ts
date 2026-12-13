import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { createApp } from './app.ts';
import { openDb } from './db.ts';

// sem DATABASE_URL: banco embutido só na memória
const db = await openDb();
const server = createApp(db).listen(0);
let base = '';
before(() => { base = `http://localhost:${(server.address() as AddressInfo).port}/api`; });
after(async () => {
  server.close();
  await db.close();
});

function client() {
  let cookie = '';
  return async (method: string, path: string, body?: object) => {
    const res = await fetch(base + path, {
      method,
      headers: { 'content-type': 'application/json', cookie },
      body: body && JSON.stringify(body),
    });
    cookie = res.headers.get('set-cookie')?.split(';')[0] ?? cookie;
    return { status: res.status, body: res.status === 204 ? null : await res.json() };
  };
}

test('conta, conjuntos, marcação, compartilhamento e isolamento', async () => {
  const ana = client();
  const bia = client();
  const anon = client();
  assert.equal((await ana('POST', '/auth/register', { name: 'Ana', email: 'ana@ex.com', password: 'segredo123' })).status, 201);
  assert.equal((await bia('POST', '/auth/register', { name: 'Bia', email: 'bia@ex.com', password: 'segredo123' })).status, 201);
  assert.equal((await anon('POST', '/auth/login', { email: 'ana@ex.com', password: 'errada000' })).status, 401);
  assert.equal((await anon('GET', '/lists')).status, 401);

  const list = (await ana('POST', '/lists', { title: 'Animes' })).body.id;
  const topic = (await ana('POST', `/lists/${list}/topics`, { name: 'Shonen' })).body.id;
  const naruto = (await ana('POST', `/topics/${topic}/works`, { title: 'Naruto', tags: ['ninja'] })).body.id;
  const serie = (await ana('POST', `/topics/${topic}/works`, { title: 'Shippuden', parentId: naruto, section: 'Séries' })).body.id;
  await ana('POST', `/topics/${topic}/works`, { title: 'Temporada 1', parentId: serie, section: 'Temporadas' });
  assert.equal((await ana('POST', `/topics/${topic}/works`, { title: 'x', imageUrl: 'javascript:alert(1)' })).status, 400);

  await ana('POST', `/works/${naruto}/mark`, { status: 'done' });
  let detail = (await ana('GET', `/lists/${list}`)).body;
  assert.equal(detail.works.length, 3);
  assert.ok(detail.works.every((w: { status: string }) => w.status === 'done'));

  // outra conta não lê nem altera
  assert.equal((await bia('GET', `/lists/${list}`)).status, 404);
  assert.equal((await bia('PATCH', `/works/${naruto}`, { title: 'hack' })).status, 404);
  assert.equal((await bia('DELETE', `/topics/${topic}`)).status, 404);

  const token = (await ana('POST', `/lists/${list}/share`)).body.shareToken;
  const open = await anon('GET', `/shared/${token}`);
  assert.equal(open.body.owner, 'Ana');
  assert.ok(!JSON.stringify(open.body).includes('ana@ex.com'));

  const copy = (await bia('POST', `/shared/${token}/copy`)).body.id;
  detail = (await bia('GET', `/lists/${copy}`)).body;
  assert.equal(detail.works.length, 3);
  assert.ok(detail.works.every((w: { status: string }) => w.status === 'none'));
  assert.equal(detail.works.filter((w: { parentId: number | null }) => w.parentId === null).length, 1);

  await ana('DELETE', `/lists/${list}/share`);
  assert.equal((await anon('GET', `/shared/${token}`)).status, 404);

  await ana('DELETE', `/works/${naruto}`);
  assert.equal((await ana('GET', `/lists/${list}`)).body.works.length, 0);
});
