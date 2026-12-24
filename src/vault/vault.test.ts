import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createKeys, seal, unlock, unseal } from './crypto.ts';
import { apply, type Content } from './local.ts';

test('senha e código abrem o mesmo conteúdo; o resto não', async () => {
  const { key, header, code } = await createKeys('minha senha', 1000);
  const data = await seal(key, { title: 'segredo' });
  assert.ok(!data.includes('segredo') && !JSON.stringify(header).includes(code));
  for (const [secret, kind] of [['minha senha', 'password'], [code.toLowerCase().replace(/-/g, ' '), 'recovery']] as const)
    assert.deepEqual(await unseal(await unlock(header, secret, kind), data), { title: 'segredo' });
  await assert.rejects(unlock(header, 'outra senha', 'password'), /incorreta/);
  await assert.rejects(unlock(header, 'AAAA', 'recovery'), /incorreto/);
});

test('ações da lista no conteúdo decifrado', () => {
  const content: Content = { topics: [], works: [] };
  const post = (path: string, body: object) => apply(content, 'POST', path, body) as { id: number };
  const topic = post('/lists/-1/topics', { name: 'Animes' }).id;
  const add = (title: string, parentId: number | null = null) => post(`/topics/${topic}/works`, { title, parentId, tags: [' a ', 'a'] }).id;
  const [a, b] = [add('A'), add('B')];
  const child = add('A1', a);
  apply(content, 'PATCH', `/works/${child}`, { epFirst: '1', epLast: '2' });
  post(`/works/${child}/episode`, { n: 1, seen: true });
  assert.equal(content.works.find((w) => w.id === child)!.status, 'doing');
  post(`/topics/${topic}/order`, { ids: [b, a], id: b, section: 'G' });
  assert.equal(content.works.filter((w) => w.parentId === null).map((w) => w.title).join(''), 'BA');
  const copy = post(`/works/${a}/duplicate`, {}).id;
  assert.equal(content.works.filter((w) => w.parentId === copy).length, 1);
  assert.throws(() => post(`/works/${a}/move`, { topicId: topic, parentId: child }), /dentro dela mesma/);
  apply(content, 'DELETE', `/works/${a}`);
  assert.deepEqual(content.works.map((w) => w.title).sort(), ['A', 'A1', 'B']);
  assert.ok(content.works.every((w) => w.id < 0 && w.tags.join() === 'a'));
});
