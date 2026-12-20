import { lookup } from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import { createBrotliDecompress, createGunzip } from 'node:zlib';

/*
 * Descobre a foto principal de uma página. O endereço vem de quem usa o site, então o
 * servidor só conversa com IPs públicos: conferidos na hora de conectar, a cada redirecionamento.
 */

const internal = new BlockList();
for (const [net, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3],
] as const) internal.addSubnet(net, bits, 'ipv4');
const global6 = new BlockList();
global6.addSubnet('2000::', 3, 'ipv6');
const tunnel6 = new BlockList();
tunnel6.addSubnet('2002::', 16, 'ipv6');

export const isInternal = (ip: string) =>
  isIP(ip) === 4 ? internal.check(ip, 'ipv4') : !global6.check(ip, 'ipv6') || tunnel6.check(ip, 'ipv6');

type Guard = (ip: string) => boolean;

function get(url: URL, blocked: Guard, signal: AbortSignal) {
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (!/^https?:$/.test(url.protocol) || (isIP(host) && blocked(host))) throw new Error('endereço não permitido');
  const guarded: LookupFunction = (name, options, done) =>
    lookup(name, { ...options, all: true }, (err, found) => {
      if (err || !found.length || found.some((a) => blocked(a.address)))
        return done(err ?? new Error('endereço não permitido'), '', 4);
      if (options.all) (done as (e: null, a: typeof found) => void)(null, found);
      else done(null, found[0].address, found[0].family);
    });
  return new Promise<http.IncomingMessage>((ok, fail) => {
    const headers = { 'user-agent': 'Mozilla/5.0 (compatible; EstanteBot/1.0)', accept: 'text/html,image/*' };
    (url.protocol === 'https:' ? https : http).get(url, { lookup: guarded, signal, headers }, ok).on('error', fail);
  });
}

/** Lê só até o fim do <head>, onde as páginas declaram a foto. */
async function readHead(res: http.IncomingMessage) {
  const encoding = res.headers['content-encoding'];
  const body = encoding === 'gzip' ? res.pipe(createGunzip()) : encoding === 'br' ? res.pipe(createBrotliDecompress()) : res;
  let html = '';
  for await (const chunk of body) {
    html += String(chunk);
    if (html.length > 1_500_000 || /<\/head>/i.test(html)) break;
  }
  return html;
}

const attr = (tag: string, name: string) => {
  const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i'));
  return (m?.[1] ?? m?.[2])?.replace(/&amp;/g, '&');
};

function declaredImage(html: string) {
  const tags = html.match(/<(meta|link)\s[^>]*>/gi) ?? [];
  for (const key of ['og:image:secure_url', 'og:image', 'twitter:image', 'image_src']) {
    for (const tag of tags) {
      if ((attr(tag, 'property') ?? attr(tag, 'name') ?? attr(tag, 'rel')) !== key) continue;
      const value = attr(tag, 'content') ?? attr(tag, 'href');
      if (value) return value;
    }
  }
  return null;
}

/** Devolve o endereço da imagem, ou null se não der para descobrir. */
export async function findImage(address: string, blocked: Guard = isInternal): Promise<string | null> {
  const signal = AbortSignal.timeout(8000);
  try {
    let url = new URL(address);
    for (let hop = 0; hop < 4; hop++) {
      const res = await get(url, blocked, signal);
      try {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          url = new URL(res.headers.location, url);
          continue;
        }
        if (status !== 200) return null;
        const type = res.headers['content-type'] ?? '';
        if (type.startsWith('image/')) return url.href;
        const found = type.includes('html') ? declaredImage(await readHead(res)) : null;
        if (!found) return null;
        const image = new URL(found, url);
        return /^https?:$/.test(image.protocol) && image.href.length <= 1000 ? image.href : null;
      } finally {
        res.destroy();
      }
    }
    return null;
  } catch {
    return null; // fora do ar, recusado, demorou demais: para quem usa é a mesma coisa
  }
}

/** Baixa uma imagem (só IPs públicos, com limite de tamanho); null se não der. */
export async function fetchImage(address: string, max = 3_000_000, blocked: Guard = isInternal): Promise<Buffer | null> {
  const signal = AbortSignal.timeout(7000);
  try {
    let url = new URL(address);
    for (let hop = 0; hop < 4; hop++) {
      const res = await get(url, blocked, signal);
      try {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          url = new URL(res.headers.location, url);
          continue;
        }
        if (status !== 200 || !(res.headers['content-type'] ?? '').startsWith('image/')) return null;
        const chunks: Buffer[] = [];
        let size = 0;
        for await (const chunk of res) {
          size += (chunk as Buffer).length;
          if (size > max) return null;
          chunks.push(chunk as Buffer);
        }
        return Buffer.concat(chunks);
      } finally {
        res.destroy();
      }
    }
    return null;
  } catch {
    return null;
  }
}
