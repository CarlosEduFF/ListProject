/**
 * Criptografia da lista secreta, toda no navegador. Uma chave aleatória cifra o conteúdo; ela é
 * guardada trancada duas vezes, pela senha e pelo código de recuperação. O servidor não vê nenhum dos três.
 */
const ITERATIONS = 600_000;
/** Base32 de Crockford: sem I, L, O e U, que se confundem ao copiar do papel. */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

interface Lock { salt: string; iv: string; key: string }
export interface Header { v: 1; iterations: number; password: Lock; recovery: Lock }
export type Kind = 'password' | 'recovery';

const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));

function toBase64(data: ArrayBuffer | Uint8Array) {
  const bytes = new Uint8Array(data);
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

/** Espaços, traços e letras minúsculas não contam na hora de digitar o código. */
const normalizeCode = (code: string) => code.toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');

export const newRecoveryCode = () => Array.from(random(32), (b) => ALPHABET[b % 32]).join('').match(/.{4}/g)!.join('-');

async function wrappingKey(secret: string, kind: Kind, salt: Uint8Array<ArrayBuffer>, iterations: number) {
  const text = kind === 'recovery' ? normalizeCode(secret) : secret.normalize('NFC');
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(text), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base,
    { name: 'AES-GCM', length: 256 }, false, ['wrapKey', 'unwrapKey']);
}

export async function lock(dataKey: CryptoKey, secret: string, kind: Kind, iterations = ITERATIONS): Promise<Lock> {
  const salt = random(16);
  const iv = random(12);
  const key = await crypto.subtle.wrapKey('raw', dataKey, await wrappingKey(secret, kind, salt, iterations), { name: 'AES-GCM', iv });
  return { salt: toBase64(salt), iv: toBase64(iv), key: toBase64(key) };
}

export async function createKeys(password: string, iterations = ITERATIONS) {
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  const code = newRecoveryCode();
  const header: Header = {
    v: 1, iterations,
    password: await lock(key, password, 'password', iterations),
    recovery: await lock(key, code, 'recovery', iterations),
  };
  return { key, header, code };
}

export async function unlock(header: Header, secret: string, kind: Kind) {
  const { salt, iv, key } = header[kind];
  const wrapping = await wrappingKey(secret, kind, fromBase64(salt), header.iterations);
  try {
    // extraível: trocar a senha ou o código tranca esta mesma chave de novo
    return await crypto.subtle.unwrapKey('raw', fromBase64(key), wrapping, { name: 'AES-GCM', iv: fromBase64(iv) },
      { name: 'AES-GCM' }, true, ['encrypt', 'decrypt']);
  } catch {
    throw new Error(kind === 'password' ? 'Senha da lista secreta incorreta.' : 'Código de recuperação incorreto.');
  }
}

export async function seal(key: CryptoKey, content: unknown) {
  const iv = random(12);
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(content)));
  return `${toBase64(iv)}.${toBase64(data)}`;
}

export async function unseal<T>(key: CryptoKey, sealed: string): Promise<T> {
  const [iv, data] = sealed.split('.');
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(iv) }, key, fromBase64(data));
  return JSON.parse(new TextDecoder().decode(plain)) as T;
}
