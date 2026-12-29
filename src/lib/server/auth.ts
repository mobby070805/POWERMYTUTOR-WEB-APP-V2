/**
 * Accounts and sessions (server only).
 *
 * - Passwords: scrypt with a random salt per user; only the hash is stored. Google sign-in accounts
 *   may have no password at all.
 * - Sessions: a random 256-bit token in an httpOnly cookie; the database keeps only its SHA-256,
 *   so a leaked database can't be used to log in. 30 days, renewed while in use.
 * - Login attempts are rate-limited per email and per IP.
 * - Mutating requests must come from our own site (Origin check) on top of SameSite cookies.
 */
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { NextResponse, type NextRequest } from 'next/server';
import { db, type Query } from './db';

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number, opts: { N: number; r: number; p: number }) => Promise<Buffer>;

export const SESSION_COOKIE = 'pmt_session';
const SESSION_DAYS = 30;
const N = 16384;

export function newId(prefix: string) {
  return `${prefix}_${randomBytes(12).toString('base64url')}`;
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, 64, { N, r: 8, p: 1 });
  return `scrypt$${N}$8$1$${salt.toString('base64url')}$${hash.toString('base64url')}`;
}

export async function verifyPassword(password: string, stored: string | null) {
  if (!stored) return false;
  const [alg, n, r, p, salt, hash] = stored.split('$');
  if (alg !== 'scrypt') return false;
  const expected = Buffer.from(hash, 'base64url');
  const got = await scrypt(password, Buffer.from(salt, 'base64url'), expected.length, { N: Number(n), r: Number(r), p: Number(p) });
  return got.length === expected.length && timingSafeEqual(got, expected);
}

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

function clientIp(req: NextRequest) {
  return (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || req.headers.get('x-real-ip') || '';
}

export async function createSession(userId: string, req: NextRequest, q?: Query) {
  const token = randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + SESSION_DAYS * 86400_000);
  const run = q ?? (await db()).query;
  await run(`insert into sessions (token_hash, user_id, expires_at, user_agent, ip) values ($1, $2, $3, $4, $5)`, [
    sha(token),
    userId,
    expires.toISOString(),
    (req.headers.get('user-agent') ?? '').slice(0, 300),
    clientIp(req),
  ]);
  return { token, expires };
}

export function setSessionCookie(res: NextResponse, token: string, expires: Date) {
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    expires,
  });
}

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: string;
  workspaceId: string;
  /** Proven by a link we emailed, a password reset, or Google (which only gives us verified emails). */
  emailVerified: boolean;
}

/** The signed-in user for this request, or null. Extends the session when it's past half-life. */
export async function getSession(req: NextRequest): Promise<SessionUser | null> {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  if (!token || token.length > 100) return null;
  const { query } = await db();
  const { rows } = await query<{ id: string; email: string; name: string; role: string; workspace_id: string; expires_at: string; verified: boolean }>(
    `select u.id, u.email, u.name, u.role, u.workspace_id, s.expires_at, (u.email_verified_at is not null) as verified
       from sessions s join users u on u.id = s.user_id
      where s.token_hash = $1 and s.expires_at > now()`,
    [sha(token)],
  );
  const r = rows[0];
  if (!r) return null;
  if (new Date(r.expires_at).getTime() - Date.now() < (SESSION_DAYS / 2) * 86400_000) {
    await query(`update sessions set expires_at = $2 where token_hash = $1`, [sha(token), new Date(Date.now() + SESSION_DAYS * 86400_000).toISOString()]);
  }
  return { id: r.id, email: r.email, name: r.name, role: r.role, workspaceId: r.workspace_id, emailVerified: Boolean(r.verified) };
}

export async function destroySession(req: NextRequest) {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  if (token) await (await db()).query(`delete from sessions where token_hash = $1`, [sha(token)]);
}

/** Allows `max` attempts per key per window; returns false when the limit is hit. */
export async function allowAttempt(key: string, max = 10, windowMinutes = 15) {
  const { query } = await db();
  const { rows } = await query<{ count: number }>(
    `insert into login_attempts (key, count, window_start) values ($1, 1, now())
     on conflict (key) do update set
       count = case when login_attempts.window_start < now() - make_interval(mins => $2) then 1 else login_attempts.count + 1 end,
       window_start = case when login_attempts.window_start < now() - make_interval(mins => $2) then now() else login_attempts.window_start end
     returning count`,
    [key, windowMinutes],
  );
  return Number(rows[0]?.count ?? 0) <= max;
}

export async function clearAttempts(keys: string[]) {
  await (await db()).query(`delete from login_attempts where key = any($1)`, [keys]);
}

export function attemptKeys(req: NextRequest, email: string) {
  return [`email:${email}`, `ip:${clientIp(req)}`];
}

/** Rejects cross-site POSTs: the Origin, when present, must be this site. */
export function sameOrigin(req: NextRequest) {
  const origin = req.headers.get('origin');
  if (!origin) return true;
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

const listed = (name: string, email: string) =>
  (process.env[name] ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
    .includes(email.toLowerCase());

/** Platform owners: the /admin console (every customer's data) and no subscription needed. */
export function isAdmin(email: string) {
  return listed('ADMIN_EMAILS', email);
}

/** Complimentary accounts (FREE_ACCESS_EMAILS): the Pro plan without paying, but no admin console. */
export function isComplimentary(email: string) {
  return !isAdmin(email) && listed('FREE_ACCESS_EMAILS', email);
}

export function hasFreeAccess(email: string) {
  return isAdmin(email) || listed('FREE_ACCESS_EMAILS', email);
}

/** The app's public address: APP_URL when set (production), else this request's host. */
export function appOrigin(req: NextRequest) {
  const fixed = process.env.APP_URL?.trim().replace(/\/$/, '');
  if (fixed) return fixed;
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? req.nextUrl.host;
  const proto = req.headers.get('x-forwarded-proto') ?? req.nextUrl.protocol.replace(':', '');
  return `${proto}://${host}`;
}

/** Single-use emailed link tokens (verify / reset). Only the SHA-256 is stored. */
export async function createEmailToken(userId: string, purpose: 'verify' | 'reset', minutes: number) {
  const token = randomBytes(32).toString('base64url');
  const { query } = await db();
  await query(`delete from email_tokens where user_id = $1 and purpose = $2`, [userId, purpose]);
  await query(`insert into email_tokens (token_hash, user_id, purpose, expires_at) values ($1, $2, $3, $4)`, [
    sha(token),
    userId,
    purpose,
    new Date(Date.now() + minutes * 60_000).toISOString(),
  ]);
  return token;
}

/** Uses up a token; returns its user id when it was valid. */
export async function consumeEmailToken(token: string, purpose: 'verify' | 'reset', q?: Query) {
  if (!token || token.length > 100) return null;
  const run = q ?? (await db()).query;
  const { rows } = await run<{ user_id: string }>(
    `delete from email_tokens where token_hash = $1 and purpose = $2 returning user_id, expires_at > now() as fresh`,
    [sha(token), purpose],
  );
  const r = rows[0] as { user_id: string; fresh?: boolean } | undefined;
  return r && r.fresh ? r.user_id : null;
}

export async function destroyUserSessions(userId: string, q?: Query) {
  const run = q ?? (await db()).query;
  await run(`delete from sessions where user_id = $1`, [userId]);
}
