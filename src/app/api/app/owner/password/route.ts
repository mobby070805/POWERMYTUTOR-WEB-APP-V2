import { createHash } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { SESSION_COOKIE, destroyUserSessions, hashPassword, json, verifyPassword } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { appAllowAttempt, requireAppRole } from '@/lib/server/appAuth';

export const dynamic = 'force-dynamic';

/**
 * The Admin changes their own password: { current, next }. It is the website account's password, so
 * the website uses the new one too. Their website sign-ins and other phones are signed out; this phone stays.
 */
export async function POST(req: NextRequest) {
  const auth = await requireAppRole(req, ['owner']);
  if (!auth.user) return auth.error;
  const b = (await req.json().catch(() => null)) as { current?: string; next?: string } | null;
  const current = String(b?.current ?? '');
  const next = String(b?.next ?? '');
  if (next.length < 8) return json({ error: 'The new password must be at least 8 characters.' }, 400);
  if (next.length > 200) return json({ error: 'The new password is too long.' }, 400);
  if (next === current) return json({ error: 'The new password must be different.' }, 400);
  if (!(await appAllowAttempt(`opw:${auth.user.subjectId}`, 5))) return json({ error: 'Too many tries. Please wait 15 minutes.' }, 429);

  const { query } = await db();
  const { rows } = await query<{ password_hash: string | null }>(`select password_hash from users where id = $1`, [auth.user.subjectId]);
  if (!rows[0]?.password_hash) return json({ error: 'This account signs in with Google. Change it in your Google account.' }, 400);
  if (!(await verifyPassword(current, rows[0].password_hash))) return json({ error: 'Your current password is wrong.' }, 401);
  await query(`update users set password_hash = $2 where id = $1`, [auth.user.subjectId, await hashPassword(next)]);
  const token = /^Bearer\s+(\S+)$/i.exec(req.headers.get('authorization') ?? '')?.[1] ?? '';
  const keep = createHash('sha256').update(token).digest('hex');
  // From the website: this browser stays signed in, every other sign-in (website and phones) ends.
  const web = token ? '' : req.cookies.get(SESSION_COOKIE)?.value ?? '';
  if (web) await query(`delete from sessions where user_id = $1 and token_hash <> $2`, [auth.user.subjectId, createHash('sha256').update(web).digest('hex')]);
  else await destroyUserSessions(auth.user.subjectId);
  await query(`delete from app_sessions where subject_kind = 'user' and subject_id = $1 and token_hash <> $2`, [auth.user.subjectId, keep]);
  return json({ ok: true });
}
