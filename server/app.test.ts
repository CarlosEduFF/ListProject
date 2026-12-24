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

function client(url = () => base) {
  let cookie = '';
  return async (method: string, path: string, body?: object) => {
    const res = await fetch(url() + path, {
      method,
      headers: { 'content-type': 'application/json', cookie },
      body: body && JSON.stringify(body),
    });
    cookie = res.headers.get('set-cookie')?.split(';')[0] ?? cookie;
    return { status: res.status, body: res.status === 204 ? null : await res.json() };
  };
}

test('recuperação e troca de senha', async () => {
  const cris = client();
  await cris('POST', '/auth/register', { name: 'Cris', email: 'cris@ex.com', password: 'primeira123', word: 'Abacaxi Azul' });
  const reset = (word: string, email = 'cris@ex.com') => cris('POST', '/auth/reset', { email, word, password: 'segunda123' });
  assert.equal((await reset('errada')).status, 400);
  assert.equal((await reset('abacaxi azul', 'ninguem@ex.com')).status, 400);
  assert.equal((await reset('  ABACAXI azul ')).status, 204);
  assert.equal((await cris('GET', '/lists')).status, 401); // a redefinição encerra as sessões
  assert.equal((await cris('POST', '/auth/login', { email: 'cris@ex.com', password: 'primeira123' })).status, 401);
  assert.equal((await cris('POST', '/auth/login', { email: 'cris@ex.com', password: 'segunda123' })).status, 200);
  assert.equal((await cris('POST', '/me/password', { current: 'errada000', next: 'quarta1234' })).status, 403);
  assert.equal((await cris('POST', '/me/password', { current: 'segunda123', next: 'quarta1234' })).status, 204);
  assert.equal((await cris('GET', '/lists')).status, 200);
  assert.equal((await cris('POST', '/me/word', { password: 'errada000', word: 'outra palavra' })).status, 403);
  assert.equal((await cris('POST', '/me/word', { password: 'quarta1234', word: 'curta' })).status, 400);
  assert.equal((await cris('POST', '/me/word', { password: 'quarta1234', word: 'outra palavra' })).status, 204);
  assert.equal((await cris('POST', '/auth/reset', { email: 'cris@ex.com', word: 'abacaxi azul', password: 'quinta1234' })).status, 400);
  assert.equal((await cris('PATCH', '/me', { name: 'Cris', email: 'novo@ex.com' })).status, 403);
  assert.equal((await cris('PATCH', '/me', { name: 'Cris N', email: 'cris@ex.com' })).status, 200);
  assert.deepEqual((await cris('GET', '/me/stats')).body, { lists: 0, hasWord: true, total: 0, done: 0 });
});

test('palavra secreta: trava por conta depois de muitos erros', async () => {
  const anon = client();
  const tentar = (email: string, word: string) => anon('POST', '/auth/reset', { email, word, password: 'qualquer123' });
  for (let i = 0; i < 5; i++) assert.equal((await tentar('alvo@ex.com', 'chute' + i)).status, 400);
  assert.equal((await tentar('alvo@ex.com', 'chute9')).status, 429);
  assert.equal((await tentar('outra@ex.com', 'chute9')).status, 400); // as outras contas não são afetadas
});

test('episódios, favorito, duplicar e mover tópico', async () => {
  const dan = client();
  await dan('POST', '/auth/register', { name: 'Dan', email: 'dan@ex.com', password: 'segredo123', word: 'minha-palavra' });
  const list = (await dan('POST', '/lists', { title: 'Tudo' })).body.id;
  const topic = (await dan('POST', `/lists/${list}/topics`, { name: 'Animes' })).body.id;
  assert.equal((await dan('POST', `/topics/${topic}/works`, { title: 'x', epFirst: 5, epLast: 1 })).status, 400);
  const id = (await dan('POST', `/topics/${topic}/works`, { title: 'Temporada', epFirst: 1, epLast: 3 })).body.id;
  const work = async (listId = list) => (await dan('GET', `/lists/${listId}`)).body.works[0];
  const ep = (n: number, seen: boolean) => dan('POST', `/works/${id}/episode`, { n, seen });

  await ep(1, true);
  assert.deepEqual([(await work()).status, (await work()).epSeen], ['doing', [1]]);
  await Promise.all([ep(2, true), ep(3, true)]);
  assert.equal((await work()).status, 'done');
  await ep(2, false); // desmarcar um de uma temporada assistida mantém os outros
  assert.deepEqual([(await work()).status, (await work()).epSeen], ['doing', [1, 3]]);
  assert.equal((await ep(9, true)).status, 400);
  await dan('POST', `/works/${id}/show-episodes`, { show: false });
  await dan('PATCH', `/works/${id}`, { fav: true });

  const copy = (await dan('POST', `/lists/${list}/duplicate`)).body.id;
  const dup = await work(copy);
  assert.deepEqual([dup.fav, dup.showEps, dup.epSeen, dup.status], [true, false, [1, 3], 'doing']);

  const moved = (await dan('POST', `/topics/${topic}/move`, { title: 'Só animes' })).body.listId;
  assert.equal((await dan('GET', `/lists/${list}`)).body.topics.length, 0);
  assert.equal((await work(moved)).title, 'Temporada');
  const eve = client();
  await eve('POST', '/auth/register', { name: 'Eve', email: 'eve@ex.com', password: 'segredo123', word: 'minha-palavra' });
  const other = (await eve('POST', '/lists', { title: 'Da Eve' })).body.id;
  assert.equal((await dan('POST', `/topics/${topic}/move`, { listId: other })).status, 404);
  assert.equal((await eve('POST', `/topics/${topic}/move`, { listId: other })).status, 404);
  assert.equal((await eve('POST', `/lists/${copy}/duplicate`)).status, 404);
});

test('conta, conjuntos, marcação, compartilhamento e isolamento', async () => {
  const ana = client();
  const bia = client();
  const anon = client();
  assert.equal((await ana('POST', '/auth/register', { name: 'Ana', email: 'ana@ex.com', password: 'segredo123', word: 'minha-palavra' })).status, 201);
  assert.equal((await bia('POST', '/auth/register', { name: 'Bia', email: 'bia@ex.com', password: 'segredo123', word: 'minha-palavra' })).status, 201);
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

test('copiar uma obra leva o que está dentro, sem as marcações', async () => {
  const dani = client();
  await dani('POST', '/auth/register', { name: 'Dani', email: 'dani@ex.com', password: 'segredo123', word: 'minha-palavra' });
  const list = (await dani('POST', '/lists', { title: 'Animes' })).body.id;
  const topic = (await dani('POST', `/lists/${list}/topics`, { name: 'Shonen' })).body.id;
  const set = (await dani('POST', `/topics/${topic}/works`, { title: 'One Piece' })).body.id;
  const film = (await dani('POST', `/topics/${topic}/works`, { title: 'Filme 7', parentId: set, section: 'Filmes', tags: ['Legendado'] })).body.id;
  await dani('POST', `/topics/${topic}/works`, { title: 'Parte 1', parentId: film });
  await dani('POST', `/works/${film}/mark`, { status: 'done' });

  const copy = (await dani('POST', `/works/${film}/duplicate`)).body.id;
  const { works } = (await dani('GET', `/lists/${list}`)).body;
  const made = works.find((w: { id: number }) => w.id === copy);
  assert.equal(works.length, 5);
  assert.deepEqual([made.title, made.parentId, made.section, made.status, made.tags], ['Filme 7', set, 'Filmes', 'none', ['Legendado']]);
  assert.equal(works.filter((w: { parentId: number }) => w.parentId === copy).length, 1);
  assert.equal((await client()('POST', `/works/${film}/duplicate`)).status, 401);
});

test('copiar ou mover para outro conjunto leva a tag de áudio do destino', async () => {
  const edu = client();
  await edu('POST', '/auth/register', { name: 'Edu', email: 'edu@ex.com', password: 'segredo123', word: 'minha-palavra' });
  const list = (await edu('POST', '/lists', { title: 'Animes' })).body.id;
  const topic = (await edu('POST', `/lists/${list}/topics`, { name: 'Shonen' })).body.id;
  const add = async (body: object) => (await edu('POST', `/topics/${topic}/works`, body)).body.id;
  const sub = await add({ title: 'One Piece', tags: ['Legendado'] });
  const film = await add({ title: 'Filme 7', parentId: sub, section: 'Filmes', tags: ['Legendado'] });
  const dub = await add({ title: 'One Piece', tags: ['Dublado'] });
  const find = async (id: number) => (await edu('GET', `/lists/${list}`)).body.works.find((w: { id: number }) => w.id === id);

  const copy = (await edu('POST', `/works/${film}/duplicate`, { topicId: topic, parentId: dub, section: 'Filmes' })).body.id;
  let made = await find(copy);
  assert.deepEqual([made.parentId, made.section, made.tags], [dub, 'Filmes', ['Dublado']]);
  assert.deepEqual((await find(film)).tags, ['Legendado']);

  assert.equal((await edu('POST', `/works/${dub}/move`, { topicId: topic, parentId: copy })).status, 400);
  assert.equal((await edu('POST', `/works/${copy}/move`, { topicId: topic, parentId: sub, section: 'Filmes' })).status, 200);
  made = await find(copy);
  assert.deepEqual([made.parentId, made.tags], [sub, ['Legendado']]);

  const other = (await edu('POST', '/lists', { title: 'Outra' })).body.id;
  const there = (await edu('POST', `/lists/${other}/topics`, { name: 'Filmes' })).body.id;
  await edu('POST', `/works/${sub}/move`, { topicId: there, parentId: null });
  const moved = (await edu('GET', `/lists/${other}`)).body.works;
  assert.deepEqual(moved.map((w: { id: number }) => w.id).sort(), [sub, film, copy].sort());
});

test('obra pública pode ser vista e adicionada por outra pessoa; privada não', async (t) => {
  // servidor próprio: o limite de cadastros por IP é contado em cada um
  const own = createApp(db).listen(0);
  t.after(() => own.close());
  const url = () => `http://localhost:${(own.address() as AddressInfo).port}/api`;
  const setup = async (name: string) => {
    const who = client(url);
    await who('POST', '/auth/register', { name, email: `${name}@ex.com`, password: 'segredo123', word: 'minha-palavra' });
    const list = (await who('POST', '/lists', { title: 'Animes' })).body.id;
    const topic = (await who('POST', `/lists/${list}/topics`, { name: 'Shonen' })).body.id;
    return { who, list, topic };
  };
  const gil = await setup('Iris');
  const hel = await setup('Hugo');
  const set = (await gil.who('POST', `/topics/${gil.topic}/works`, { title: 'Obra Publicada' })).body.id;
  await gil.who('POST', `/topics/${gil.topic}/works`, { title: 'Parte 1', parentId: set });
  await gil.who('POST', `/works/${set}/mark`, { status: 'done' });

  const found = async () => (await hel.who('GET', '/public?q=publicada')).body;
  const to = { topicId: hel.topic, parentId: null };
  assert.deepEqual(await found(), []);
  assert.equal((await hel.who('POST', `/public/${set}/copy`, to)).status, 404);

  await gil.who('PATCH', `/works/${set}`, { isPublic: true });
  const [work] = await found();
  assert.deepEqual([work.owner, work.inside, 'status' in work], ['Iris', ['Parte 1'], false]);
  assert.deepEqual((await gil.who('GET', '/public?q=publicada')).body, []);
  assert.equal((await client(url)('GET', '/public')).status, 401);
  assert.equal((await hel.who('POST', `/public/${set}/copy`, {})).status, 400);
  assert.equal((await hel.who('POST', `/public/${set}/copy`, { topicId: gil.topic })).status, 404);

  assert.equal((await hel.who('POST', `/public/${set}/copy`, to)).status, 201);
  const mine = (await hel.who('GET', `/lists/${hel.list}`)).body.works;
  assert.deepEqual(mine.map((w: { status: string; isPublic: boolean }) => [w.status, w.isPublic]), [['none', false], ['none', false]]);
});

test('lista pública aparece para os outros sem as marcações e pode ser copiada', async (t) => {
  const own = createApp(db).listen(0);
  t.after(() => own.close());
  const url = () => `http://localhost:${(own.address() as AddressInfo).port}/api`;
  const setup = async (name: string) => {
    const who = client(url);
    await who('POST', '/auth/register', { name, email: `${name}@ex.com`, password: 'segredo123', word: 'minha-palavra' });
    return who;
  };
  const lia = await setup('Lia');
  const max = await setup('Max');
  const list = (await lia('POST', '/lists', { title: 'Lista Aberta' })).body.id;
  const topic = (await lia('POST', `/lists/${list}/topics`, { name: 'Shonen' })).body.id;
  const work = (await lia('POST', `/topics/${topic}/works`, { title: 'Obra' })).body.id;
  await lia('POST', `/works/${work}/mark`, { status: 'done' });

  const found = async () => (await max('GET', '/public-lists?q=aberta')).body;
  assert.deepEqual(await found(), []);
  assert.equal((await max('GET', `/public-lists/${list}`)).status, 404);
  assert.equal((await max('POST', `/public-lists/${list}/copy`)).status, 404);
  assert.equal((await max('PATCH', `/lists/${list}`, { isPublic: true })).status, 404);

  await lia('PATCH', `/lists/${list}`, { isPublic: true });
  assert.deepEqual((await found()).map((l: { owner: string; works: number }) => [l.owner, l.works]), [['Lia', 1]]);
  assert.equal((await client(url)('GET', `/public-lists/${list}`)).status, 401);
  assert.equal((await max('GET', `/public-lists/${list}`)).body.works[0].status, 'none');
  const copy = (await max('POST', `/public-lists/${list}/copy`)).body.id;
  const mine = (await max('GET', `/lists/${copy}`)).body;
  assert.deepEqual([mine.title, mine.isPublic, mine.works[0].status], ['Lista Aberta', false, 'none']);

  await lia('PATCH', `/lists/${list}`, { isPublic: false });
  assert.deepEqual(await found(), []);
});

test('grupos no tópico podem ser renomeados e removidos', async () => {
  const fe = client();
  await fe('POST', '/auth/register', { name: 'Fe', email: 'fe@ex.com', password: 'segredo123', word: 'minha-palavra' });
  const list = (await fe('POST', '/lists', { title: 'Heróis' })).body.id;
  const topic = (await fe('POST', `/lists/${list}/topics`, { name: 'Marvel' })).body.id;
  const film = (await fe('POST', `/topics/${topic}/works`, { title: 'X-Men', section: 'Fox' })).body.id;
  await fe('POST', `/topics/${topic}/works`, { title: 'Cena', section: 'Fox', parentId: film });
  const sections = async () => (await fe('GET', `/lists/${list}`)).body.works.map((w: { section: string }) => w.section);

  await fe('POST', `/topics/${topic}/sections`, { parentId: null, from: 'Fox', to: 'X-Men da Fox' });
  assert.deepEqual(await sections(), ['X-Men da Fox', 'Fox']); // o grupo de dentro do conjunto é outro
  await fe('POST', `/topics/${topic}/sections`, { parentId: null, from: 'X-Men da Fox', to: '' });
  assert.deepEqual(await sections(), ['', 'Fox']);
  assert.equal((await client()('POST', `/topics/${topic}/sections`, { from: 'Fox', to: 'y' })).status, 401);
});

test('aparência fica salva na conta e recusa valores estranhos', async () => {
  const gil = client();
  await gil('POST', '/auth/register', { name: 'Gil', email: 'gil@ex.com', password: 'segredo123', word: 'minha-palavra' });
  assert.deepEqual((await gil('GET', '/me/theme')).body, { color: '', image: '', strength: 35 });
  const image = 'data:image/jpeg;base64,' + 'A'.repeat(300_000);
  assert.equal((await gil('PUT', '/me/theme', { color: '#1d1430', image, strength: 500 })).status, 204);
  assert.deepEqual((await gil('GET', '/me/theme')).body, { color: '#1d1430', image, strength: 100 });
  assert.equal((await gil('PUT', '/me/theme', { color: 'red;}', image: '' })).status, 400);
  assert.equal((await gil('PUT', '/me/theme', { color: '', image: 'javascript:alert(1)' })).status, 400);
  assert.equal((await gil('PUT', '/me/theme', { color: '', image: 'data:image/svg+xml;base64,AAAA' })).status, 400);
  assert.equal((await client()('GET', '/me/theme')).status, 401);
});

test('marcação de em lançamento é salva e acompanha a cópia', async (t) => {
  const own = createApp(db).listen(0);
  t.after(() => own.close());
  const url = () => `http://localhost:${(own.address() as AddressInfo).port}/api`;
  const ivo = client(url);
  await ivo('POST', '/auth/register', { name: 'Ivo', email: 'ivo@ex.com', password: 'segredo123', word: 'minha-palavra' });
  const list = (await ivo('POST', '/lists', { title: 'Mangás' })).body.id;
  const topic = (await ivo('POST', `/lists/${list}/topics`, { name: 'Mangás' })).body.id;
  const work = (await ivo('POST', `/topics/${topic}/works`, { title: 'One Piece' })).body.id;
  const flags = async () => (await ivo('GET', `/lists/${list}`)).body.works.map((w: { ongoing: boolean }) => w.ongoing);

  assert.deepEqual(await flags(), [false]);
  await ivo('PATCH', `/works/${work}`, { ongoing: true });
  await ivo('POST', `/works/${work}/mark`, { status: 'done' });
  await ivo('POST', `/works/${work}/duplicate`);
  assert.deepEqual(await flags(), [true, true]);
});

test('chave de API: criar obra pelo nome, atualizar e exportar', async () => {
  const eva = client();
  await eva('POST', '/auth/register', { name: 'Eva', email: 'eva@ex.com', password: 'segredo123', word: 'palavra-eva' });
  assert.equal((await eva('POST', '/me/tokens', { name: '' })).status, 400);
  const { token, id: tokenId } = (await eva('POST', '/me/tokens', { name: 'Minha IA' })).body;
  assert.match(token, /^est_[a-f0-9]{48}$/);
  const [listed] = (await eva('GET', '/me/tokens')).body;
  assert.ok(Number.isFinite(new Date(listed.createdAt).getTime())); // datas chegam como número, não texto
  assert.equal(JSON.stringify((await eva('GET', '/me/tokens')).body).includes(token), false); // a chave não volta a aparecer

  const bot = async (method: string, path: string, body?: object, key = token) => {
    const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` }, body: body && JSON.stringify(body) });
    return { status: res.status, body: res.status === 204 ? null : await res.json() };
  };
  assert.equal((await bot('GET', '/lists', undefined, 'est_' + '0'.repeat(48))).status, 401);
  assert.equal((await bot('POST', '/me/tokens', { name: 'outra' })).status, 401); // chave não cria chaves

  const first = await bot('POST', '/works', { list: 'Animes', topic: 'Séries', title: 'Naruto', status: 'want', year: 2002 });
  assert.equal(first.status, 201);
  assert.deepEqual([first.body.list.created, first.body.topic.created], [true, true]);
  const again = await bot('POST', '/works', { list: 'animes', topic: 'séries', title: 'NARUTO', status: 'done' });
  assert.equal(again.status, 200);
  assert.equal(again.body.id, first.body.id);
  assert.equal((await bot('POST', '/works', { list: 'Animes', topic: 'Séries', title: 'Temporada 1', parent: 'Naruto', epFirst: 1, epLast: 3 })).status, 201);
  assert.equal((await bot('POST', '/works', { list: 'Animes', topic: 'Séries', title: 'X', parent: 'Não existe' })).status, 400);
  assert.equal((await bot('POST', '/works', { list: 'Animes', title: 'Y', status: 'quase' })).status, 400);

  const lists = (await bot('GET', '/lists')).body;
  assert.equal(lists.length, 1);
  const listId = lists[0].id;
  const json = JSON.parse(await (await fetch(`${base}/lists/${listId}/export.json`, { headers: { authorization: `Bearer ${token}` } })).text());
  assert.equal(json.list.topics[0].works[0].title, 'Naruto');
  assert.equal(json.list.topics[0].works[0].status, 'done');
  assert.equal(json.list.topics[0].works[0].inside[0].title, 'Temporada 1');

  const docx = await fetch(`${base}/lists/${listId}/export.docx`, { headers: { authorization: `Bearer ${token}` } });
  assert.equal(docx.status, 200);
  assert.equal(Buffer.from(await docx.arrayBuffer()).subarray(0, 2).toString(), 'PK'); // .docx é um zip

  assert.equal((await eva('GET', '/lists/999999/export.json')).status, 404);

  assert.equal((await eva('DELETE', `/me/tokens/${tokenId}`)).status, 204);
  assert.equal((await bot('GET', '/lists')).status, 401);
  assert.equal((await fetch(base + '/openapi.json')).status, 200);
});

test('ordem arrastada das obras', async (t) => {
  // servidor próprio: os cadastros dos outros testes já gastaram o limite por IP
  const own = createApp(db).listen(0);
  t.after(() => own.close());
  const url = () => `http://localhost:${(own.address() as AddressInfo).port}/api`;
  const dani = client(url);
  await dani('POST', '/auth/register', { name: 'Dani', email: 'ordem@ex.com', password: 'primeira123', word: 'Abacaxi Azul' });
  const list = (await dani('POST', '/lists', { title: 'Ordem' })).body.id;
  const topic = (await dani('POST', `/lists/${list}/topics`, { name: 'Filmes' })).body.id;
  const add = async (title: string) => (await dani('POST', `/topics/${topic}/works`, { title })).body.id as number;
  const [a, b, c] = [await add('A'), await add('B'), await add('C')];
  const works = async () => (await dani('GET', `/lists/${list}`)).body.works as { title: string; section: string }[];
  const titles = async () => (await works()).map((w) => w.title).join('');

  assert.equal((await dani('POST', `/topics/${topic}/order`, { ids: [c, a, b], id: c, section: 'Novo' })).status, 204);
  assert.equal(await titles(), 'CAB');
  assert.equal((await works())[0].section, 'Novo');
  await add('D'); // o que chega depois vai para o fim
  assert.equal(await titles(), 'CABD');

  const eli = client(url);
  await eli('POST', '/auth/register', { name: 'Eli', email: 'intruso@ex.com', password: 'primeira123', word: 'Abacaxi Azul' });
  assert.equal((await eli('POST', `/topics/${topic}/order`, { ids: [a, b, c] })).status, 404);
  assert.equal(await titles(), 'CABD');
});

test('lista secreta: só o dono pelo navegador, sem sobrescrever versão nova', async (t) => {
  const own = createApp(db).listen(0);
  t.after(() => own.close());
  const url = () => `http://localhost:${(own.address() as AddressInfo).port}/api`;
  const [dono, outro] = [client(url), client(url)];
  await dono('POST', '/auth/register', { name: 'F', email: 'cofre@ex.com', password: 'primeira123', word: 'Abacaxi Azul' });
  await outro('POST', '/auth/register', { name: 'G', email: 'curioso@ex.com', password: 'primeira123', word: 'Abacaxi Azul' });
  const vault = { version: 0, header: { v: 1 }, data: 'AAAAAAAAAAAAAAAA.c2VncmVkbw==' };
  assert.equal((await dono('PUT', '/me/vault', vault)).body.version, 1);
  assert.equal((await dono('PUT', '/me/vault', vault)).status, 409);
  assert.equal((await dono('PUT', '/me/vault', { ...vault, version: 1 })).body.version, 2);
  assert.equal((await dono('PUT', '/me/vault', { ...vault, version: 1 })).status, 409);
  assert.equal((await outro('GET', '/me/vault')).body, null);
  const { token } = (await dono('POST', '/me/tokens', { name: 'robô' })).body;
  assert.equal((await fetch(url() + '/me/vault', { headers: { authorization: `Bearer ${token}` } })).status, 401);
  assert.equal((await dono('DELETE', '/me/vault', { password: 'errada000' })).status, 403);
  assert.equal((await dono('DELETE', '/me/vault', { password: 'primeira123' })).status, 204);
  assert.equal((await dono('GET', '/me/vault')).body, null);
});
