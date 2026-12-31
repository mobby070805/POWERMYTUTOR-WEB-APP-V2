import { createHash } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { SESSION_COOKIE, allowAttempt, getSession, hashPassword, json, sameOrigin, verifyPassword } from '@/lib/server/auth';
import { db } from '@/lib/server/db';

export const dynamic = 'force-dynamic';

/** How this account can sign in: with Google, with a password, or both. */
export async function GET(req: NextRequest) {
  const user = await getSession(req);
  if (!user) return json({ error: 'Sign in required.' }, 401);
  const { rows } = await (await db()).query<{ has_password: boolean; google: boolean }>(
    `select password_hash is not null as has_password, google_sub is not null as google from users where id = $1`,
    [user.id],
  );
  return json({ email: user.email, hasPassword: Boolean(rows[0]?.has_password), google: Boolean(rows[0]?.google) });
}

/**
 * Create a password (accounts made with Google have none) or change it. Changing needs the current
 * password; creating relies on the signed-in session. Other devices are signed out on a change.
 */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: 'Bad origin.' }, 403);
  const user = await getSession(req);
  if (!user) return json({ error: 'Sign in required.' }, 401);
  if (!(await allowAttempt(`password:${user.id}`, 10, 15))) return json({ error: 'Too many attempts. Try again in 15 minutes.' }, 429);

  const body = (await req.json().catch(() => ({}))) as { current?: string; password?: string };
  const password = String(body.password ?? '');
  if (password.length < 8) return json({ error: 'Use at least 8 characters.', field: 'password' }, 400);
  if (password.length > 200) return json({ error: 'That password is too long.', field: 'password' }, 400);

  const { query } = await db();
  const { rows } = await query<{ password_hash: string | null }>(`select password_hash from users where id = $1`, [user.id]);
  const existing = rows[0]?.password_hash ?? null;
  if (existing && !(await verifyPassword(String(body.current ?? ''), existing))) {
    return json({ error: 'Your current password isn’t right.', field: 'current' }, 400);
  }

  await query(`update users set password_hash = $2 where id = $1`, [user.id, await hashPassword(password)]);
  if (existing) {
    // A changed password should lock out anyone else who had it — keep only this device signed in.
    const token = req.cookies.get(SESSION_COOKIE)?.value ?? '';
    await query(`delete from sessions where user_id = $1 and token_hash <> $2`, [user.id, createHash('sha256').update(token).digest('hex')]);
    await query(`delete from app_sessions where subject_kind = 'user' and subject_id = $1`, [user.id]);
  }
  return json({ ok: true, created: !existing });
}
