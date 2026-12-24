/** A lista secreta aberta: só existe na memória desta aba e some ao trancar. */
import { api, intercept } from '../api.ts';
import type { ListDetail, ListSummary } from '../types.ts';
import { seal, unseal, type Header } from './crypto.ts';
import { apply, SECRET_ID, type Content } from './local.ts';

export interface Stored { version: number; header: Header; data: string }

export const TITLE = 'Lista secreta';

export async function openSession(key: CryptoKey, stored: Stored) {
  let content = await unseal<Content>(key, stored.data);
  let { version, header, data } = stored;
  let queue: Promise<unknown> = Promise.resolve();

  async function save(nextHeader: Header, nextData: string) {
    ({ version } = await api<{ version: number }>('PUT', '/me/vault', { version, header: nextHeader, data: nextData }));
    header = nextHeader;
    data = nextData;
  }
  /** Uma gravação por vez: cada uma parte do resultado da anterior. */
  const inTurn = <T>(task: () => Promise<T>) => {
    const result = queue.then(task);
    queue = result.catch(() => {});
    return result;
  };

  const detail = (): ListDetail => ({ id: SECRET_ID, title: TITLE, shareToken: null, ...structuredClone(content) });

  intercept((method, path, body) => {
    // o servidor não pode saber nem o endereço das capas desta lista
    if (path.startsWith('/image-from-page')) return Promise.reject(new Error('Na lista secreta, cole o link direto da imagem.'));
    if (method === 'GET' && path === '/lists') return Promise.resolve([{ id: SECRET_ID, title: TITLE } as ListSummary]);
    if (!/^\/(lists|topics|works)\/-\d/.test(path)) return;
    if (method === 'GET') return Promise.resolve(detail());
    return inTurn(async () => {
      const next = structuredClone(content);
      const result = apply(next, method, path, body as Record<string, unknown>);
      await save(header, await seal(key, next));
      content = next;
      return result;
    });
  });

  return {
    key,
    header: () => header,
    detail,
    rekey: (nextHeader: Header) => inTurn(() => save(nextHeader, data)),
    close: () => intercept(null),
  };
}

export type Session = Awaited<ReturnType<typeof openSession>>;
