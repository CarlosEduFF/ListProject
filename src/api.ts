type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
/** Responde no lugar do servidor; sem resposta (undefined), o pedido segue normalmente. */
type Local = (method: Method, path: string, body?: object) => Promise<unknown> | undefined;

let local: Local | null = null;
export const intercept = (next: Local | null) => { local = next; };

export async function api<T = null>(method: Method, path: string, body?: object): Promise<T> {
  const answer = local?.(method, path, body);
  if (answer) return answer as Promise<T>;
  let res: Response;
  try {
    res = await fetch('/api' + path, {
      method,
      headers: body ? { 'content-type': 'application/json' } : undefined,
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new Error('Sem conexão com o servidor. Confira se ele está rodando.');
  }
  if (res.status === 204) return null as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error ?? 'O servidor não respondeu como esperado.');
  return data as T;
}
