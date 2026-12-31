import type { NextRequest } from 'next/server';
import { nextPath } from '@/lib/server/access';
import { consumeEmailToken, createSession, destroyUserSessions, hashPassword, json, sameOrigin, setSessionCookie } from '@/lib/server/auth';
import { db } from '@/lib/server/db';

export const dynamic = 'force-dynamic';

/** Sets a new password from an emailed link, signs every other device out and signs in here. */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: 'Bad origin.' }, 403);
  const body = (await req.json().catch(() => ({}))) as { token?: string; password?: string };
  const password = String(body.password ?? '');
  if (password.length < 8) return json({ error: 'Use at least 8 characters for your password.', field: 'password' }, 400);
  if (password.length > 200) return json({ error: 'That password is too long.', field: 'password' }, 400);
  const hash = await hashPassword(password);
  const { tx } = await db();
  const out = await tx(async (q) => {
    const userId = await consumeEmailToken(String(body.token ?? ''), 'reset', q);
    if (!userId) return null;
    // Opening the emailed link also proves the inbox.
    const { rows } = await q<{ id: string; email: string; name: string; role: string; workspace_id: string }>(
      `update users set password_hash = $2, email_verified_at = coalesce(email_verified_at, now()), last_login_at = now() where id = $1
       returning id, email, name, role, workspace_id`,
      [userId, hash],
    );
    await destroyUserSessions(userId, q);
    await q(`delete from app_sessions where subject_kind = 'user' and subject_id = $1`, [userId]);
    return { user: rows[0], session: await createSession(userId, req, q) };
  });
  if (!out) return json({ error: 'This link has expired or was already used. Ask for a new one.' }, 400);
  const u = out.user;
  const res = json({
    ok: true,
    next: await nextPath({ id: u.id, email: u.email, name: u.name, role: u.role, workspaceId: u.workspace_id, emailVerified: true }),
  });
  setSessionCookie(res, out.session.token, out.session.expires);
  return res;
}
