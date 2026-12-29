import type { NextRequest } from 'next/server';
import { EMAIL, allowAttempt, attemptKeys, clearAttempts, createSession, json, sameOrigin, setSessionCookie, verifyPassword } from '@/lib/server/auth';
import { nextPath } from '@/lib/server/access';
import { db } from '@/lib/server/db';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: 'Bad origin.' }, 403);
  const body = (await req.json().catch(() => ({}))) as { email?: string; password?: string };
  const email = String(body.email ?? '').trim().toLowerCase();
  const password = String(body.password ?? '');
  if (!EMAIL.test(email) || !password) return json({ error: 'Enter your email and password.' }, 400);

  const keys = attemptKeys(req, email);
  const okEmail = await allowAttempt(keys[0]);
  const okIp = await allowAttempt(keys[1], 30);
  if (!okEmail || !okIp) return json({ error: 'Too many attempts. Wait 15 minutes and try again.' }, 429);

  const { query } = await db();
  const { rows } = await query<{ id: string; password_hash: string | null; workspace_id: string; name: string; role: string; verified: boolean }>(
    `select id, password_hash, workspace_id, name, role, (email_verified_at is not null) as verified from users where email = $1`,
    [email],
  );
  const user = rows[0];
  // Same message either way, so the form doesn't reveal which emails have accounts.
  if (!user || !(await verifyPassword(password, user.password_hash)))
    return json({ error: 'Wrong email or password. If you signed up with Google, use “Continue with Google”.' }, 401);

  await clearAttempts([keys[0]]);
  await query(`update users set last_login_at = now() where id = $1`, [user.id]);
  const session = await createSession(user.id, req);
  const next = await nextPath({ id: user.id, email, name: user.name, role: user.role, workspaceId: user.workspace_id, emailVerified: Boolean(user.verified) });
  const res = json({ ok: true, next });
  setSessionCookie(res, session.token, session.expires);
  return res;
}
