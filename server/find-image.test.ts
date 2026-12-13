import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { findImage, isInternal } from './find-image.ts';

const site = createServer((req, res) => {
  if (req.url === '/ida') return void res.writeHead(302, { location: '/pagina' }).end();
  if (req.url === '/foto.jpg') return void res.writeHead(200, { 'content-type': 'image/jpeg' }).end('x');
  res.writeHead(200, { 'content-type': 'text/html' });
  res.end(req.url === '/pagina' ? '<head><meta property="og:image" content="/foto.jpg?a=1&amp;b=2"></head>' : '<head></head>');
}).listen(0, '127.0.0.1');
let base = '';
before(async () => {
  if (!site.listening) await once(site, 'listening');
  base = `http://127.0.0.1:${(site.address() as AddressInfo).port}`;
});
after(() => { site.close(); });

test('acha a foto declarada pela página', async () => {
  const open = () => false;
  assert.equal(await findImage(`${base}/ida`, open), `${base}/foto.jpg?a=1&b=2`);
  assert.equal(await findImage(`${base}/foto.jpg`, open), `${base}/foto.jpg`);
  assert.equal(await findImage(`${base}/nada`, open), null);
});

test('não acessa a rede interna', async () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.0.1', '169.254.169.254', '::1', '::ffff:127.0.0.1', 'fd00::1'])
    assert.ok(isInternal(ip), ip);
  assert.ok(!isInternal('8.8.8.8'));
  assert.ok(!isInternal('2606:4700::1111'));
  assert.equal(await findImage(`${base}/pagina`), null);
  assert.equal(await findImage(`http://localhost:${new URL(base).port}/pagina`), null);
  assert.equal(await findImage('file:///etc/passwd'), null);
});
