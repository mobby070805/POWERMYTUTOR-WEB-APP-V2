import type { NextRequest } from 'next/server';
import { EMAIL, allowAttempt, appOrigin, attemptKeys, createEmailToken, json, sameOrigin } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { sendResetEmail } from '@/lib/server/email';

export const dynamic = 'force-dynamic';

/** Emails a reset link. Always answers the same way, so it can't be used to discover accounts. */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: 'Bad origin.' }, 403);
  const body = (await req.json().catch(() => ({}))) as { email?: string };
  const email = String(body.email ?? '').trim().toLowerCase();
  if (!EMAIL.test(email)) return json({ error: 'Enter a valid email address.' }, 400);
  const [byEmail, byIp] = attemptKeys(req, email);
  if (!(await allowAttempt(`reset:${byEmail}`, 3, 60)) || !(await allowAttempt(`reset:${byIp}`, 20, 60)))
    return json({ error: 'Too many requests. Try again in an hour.' }, 429);
  const { rows } = await (await db()).query<{ id: string }>(`select id from users where email = $1`, [email]);
  if (rows[0]) {
    const token = await createEmailToken(rows[0].id, 'reset', 60);
    await sendResetEmail(email, `${appOrigin(req)}/reset-password?token=${token}`).catch((e) => console.error('reset email', e));
  }
  return json({ ok: true });
}
