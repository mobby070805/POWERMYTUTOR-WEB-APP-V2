import type { NextRequest } from 'next/server';
import { EMAIL, allowAttempt, attemptKeys, createSession, hashPassword, json, newId, sameOrigin, setSessionCookie } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { passwordSignupsEnabled } from '@/lib/server/email';
import { sendVerification } from '@/lib/server/verification';

export const dynamic = 'force-dynamic';

/**
 * Creates a customer with email + password: a fresh, empty workspace and its owner account, signs
 * them in and emails a confirmation link. Nothing else opens until the email is confirmed.
 */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: 'Bad origin.' }, 403);
  if (process.env.ALLOW_SIGNUPS === 'false') return json({ error: 'Sign-ups are closed right now.' }, 403);
  if (!passwordSignupsEnabled()) return json({ error: 'Sign up with Google for now. Email sign-up opens soon.' }, 403);
  const body = (await req.json().catch(() => ({}))) as { name?: string; email?: string; password?: string };
  const name = String(body.name ?? '').trim().slice(0, 80);
  const email = String(body.email ?? '').trim().toLowerCase().slice(0, 200);
  const password = String(body.password ?? '');
  if (!name) return json({ error: 'Enter your name.', field: 'name' }, 400);
  if (!EMAIL.test(email)) return json({ error: 'Enter a valid email address.', field: 'email' }, 400);
  if (password.length < 8) return json({ error: 'Use at least 8 characters for your password.', field: 'password' }, 400);
  if (password.length > 200) return json({ error: 'That password is too long.', field: 'password' }, 400);
  if (!(await allowAttempt(attemptKeys(req, email)[1], 20, 60))) return json({ error: 'Too many attempts. Try again in an hour.' }, 429);

  const { tx } = await db();
  const passwordHash = await hashPassword(password);
  try {
    const created = await tx(async (q) => {
      const existing = await q(`select 1 from users where email = $1`, [email]);
      if (existing.rows.length) throw Object.assign(new Error('exists'), { code: 'EXISTS' });
      const workspaceId = newId('ws');
      const userId = newId('usr');
      await q(`insert into workspaces (id, name) values ($1, $2)`, [workspaceId, '']);
      await q(`insert into users (id, workspace_id, email, name, password_hash, role, last_login_at) values ($1, $2, $3, $4, $5, 'owner', now())`, [
        userId,
        workspaceId,
        email,
        name,
        passwordHash,
      ]);
      return { userId, session: await createSession(userId, req, q) };
    });
    const { session } = created;
    // The account exists either way; if the email fails, the next page offers "Send again".
    await sendVerification(req, { id: created.userId, email, name }).catch((e) => console.error('verify email', e));
    const res = json({ ok: true, next: '/verify-email' });
    setSessionCookie(res, session.token, session.expires);
    return res;
  } catch (e) {
    if ((e as { code?: string }).code === 'EXISTS') return json({ error: 'An account with this email already exists. Log in instead.', field: 'email' }, 409);
    throw e;
  }
}
