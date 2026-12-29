import type { NextRequest } from 'next/server';
import { createHash } from 'node:crypto';
import { EMAIL, destroyUserSessions, hashPassword, json } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { createAppSession } from '@/lib/server/appAuth';

export const dynamic = 'force-dynamic';

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

/**
 * Admin sets a new password with the emailed code: { email, code, password } → { token } (signed in).
 * After 5 wrong codes the code stops working. The same password then works on the website; every other
 * website and app sign-in of this account is signed out.
 */
export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => null)) as { email?: string; code?: string; password?: string } | null;
  const email = String(b?.email ?? '').trim().toLowerCase();
  const code = String(b?.code ?? '').replace(/\D/g, '');
  const password = String(b?.password ?? '');
  if (!EMAIL.test(email) || code.length !== 6) return json({ error: 'Enter the 6-digit code from the email.' }, 400);
  if (password.length < 8) return json({ error: 'Use at least 8 characters for your password.' }, 400);
  if (password.length > 200) return json({ error: 'That password is too long.' }, 400);

  const { tx } = await db();
  const hash = await hashPassword(password);
  const out = await tx(async (q) => {
    // Use up one try FIRST, in a single step, so many guesses sent at the same moment can't get
    // more than 5 tries between them (the counter is checked and raised together).
    const { rows } = await q<{ code_hash: string; tries: number }>(
      `update app_reset_codes set tries = tries + 1 where email = $1 and tries < 5 and expires_at > now() returning code_hash, tries`,
      [email],
    );
    const r = rows[0];
    if (!r) {
      const { rows: why } = await q<{ live: boolean }>(`select expires_at > now() as live from app_reset_codes where email = $1`, [email]);
      return { error: why[0]?.live ? 'Too many wrong codes. Ask for a new one.' : 'This code has expired. Ask for a new one.' };
    }
    if (r.code_hash !== sha(`${email}:${code}`)) {
      const left = 5 - r.tries;
      return { error: left > 0 ? `That code isn’t right. ${left} ${left === 1 ? 'try' : 'tries'} left.` : 'That code isn’t right. Ask for a new one.' };
    }
    const { rows: us } = await q<{ id: string; workspace_id: string }>(
      `update users set password_hash = $2, email_verified_at = coalesce(email_verified_at, now()) where email = $1 returning id, workspace_id`,
      [email, hash],
    );
    if (!us[0]) return { error: 'This code has expired. Ask for a new one.' };
    await q(`delete from app_reset_codes where email = $1`, [email]);
    await destroyUserSessions(us[0].id, q);
    await q(`delete from app_sessions where subject_kind = 'user' and subject_id = $1`, [us[0].id]);
    return { user: us[0] };
  });
  if ('error' in out) return json({ error: out.error }, 400);
  const token = await createAppSession({ role: 'owner', subjectKind: 'user', subjectId: out.user.id, workspaceId: out.user.workspace_id }, req);
  return json({ ok: true, token, role: 'owner' });
}
