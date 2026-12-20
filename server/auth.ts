import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { Request, Response } from 'express';
import type { Db } from './db.ts';

const SESSION_MS = 1000 * 60 * 60 * 24 * 30;
const COOKIE = 'sessao';

export const sha = (v: string) => createHash('sha256').update(v).digest('hex');

export function hashPassword(password: string, salt = randomBytes(16).toString('hex')) {
  return { salt, hash: scryptSync(password, salt, 64).toString('hex') };
}

export function checkPassword(password: string, salt: string, hash: string) {
  return timingSafeEqual(Buffer.from(hashPassword(password, salt).hash, 'hex'), Buffer.from(hash, 'hex'));
}

function readToken(req: Request) {
  const match = req.headers.cookie?.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([a-f0-9]+)`));
  return match?.[1];
}

export async function startSession(db: Db, res: Response, userId: number) {
  const token = randomBytes(32).toString('hex');
  await db.query('DELETE FROM sessions WHERE expires_at < $1', [Date.now()]);
  await db.query('INSERT INTO sessions VALUES ($1, $2, $3)', [sha(token), userId, Date.now() + SESSION_MS]);
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: SESSION_MS,
  });
}

export async function endSession(db: Db, req: Request, res: Response) {
  const token = readToken(req);
  if (token) await db.query('DELETE FROM sessions WHERE token_hash = $1', [sha(token)]);
  res.clearCookie(COOKIE);
}

type Me = { id: number; name: string; email: string };

/** Quem está logado no navegador (cookie). */
export async function sessionUser(db: Db, req: Request) {
  const token = readToken(req);
  if (!token) return null;
  const [user] = await db.query<Me>(
    `SELECT u.id, u.name, u.email FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > $2`,
    [sha(token), Date.now()],
  );
  return user ?? null;
}

export const API_TOKEN_PREFIX = 'est_';

/** Quem está usando uma chave de API (cabeçalho Authorization: Bearer est_...). */
async function tokenUser(db: Db, req: Request) {
  const token = req.headers.authorization?.match(/^Bearer\s+(est_[a-f0-9]{48})$/i)?.[1];
  if (!token) return null;
  const hash = sha(token.toLowerCase());
  const [user] = await db.query<Me>(
    `SELECT u.id, u.name, u.email FROM api_tokens t JOIN users u ON u.id = t.user_id WHERE t.token_hash = $1`, [hash]);
  if (user) await db.query('UPDATE api_tokens SET last_used = $1 WHERE token_hash = $2', [Date.now(), hash]);
  return user ?? null;
}

export async function currentUser(db: Db, req: Request) {
  return (await tokenUser(db, req)) ?? (await sessionUser(db, req));
}
