import type { NextRequest } from 'next/server';
import { allowAttempt, json } from '@/lib/server/auth';
import { requireAppRole } from '@/lib/server/appAuth';
import { sendVerification } from '@/lib/server/verification';

export const dynamic = 'force-dynamic';

/** Owner: send the "confirm your email" link again. Returns { verified } when already confirmed. */
export async function POST(req: NextRequest) {
  const auth = await requireAppRole(req, ['owner']);
  if (!auth.user) return auth.error;
  const u = auth.user;
  if (u.emailVerified) return json({ ok: true, verified: true });
  if (!(await allowAttempt(`verify:${u.subjectId}`, 5, 60))) return json({ error: 'Sent too many times. Try again in an hour.' }, 429);
  await sendVerification(req, { id: u.subjectId, email: u.login, name: u.name });
  return json({ ok: true, verified: false });
}
