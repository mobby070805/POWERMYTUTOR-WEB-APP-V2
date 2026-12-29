import type { NextRequest } from 'next/server';
import { allowAttempt, getSession, json, sameOrigin } from '@/lib/server/auth';
import { sendVerification } from '@/lib/server/verification';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: 'Bad origin.' }, 403);
  const user = await getSession(req);
  if (!user) return json({ error: 'Sign in required.' }, 401);
  if (user.emailVerified) return json({ ok: true, verified: true });
  if (!(await allowAttempt(`mail:${user.id}`, 5, 60)))
    return json({ error: 'We’ve sent a few already. Check your spam folder, or try again in an hour.' }, 429);
  try {
    await sendVerification(req, user);
  } catch {
    return json({ error: 'Couldn’t send the email right now. Try again in a minute.' }, 502);
  }
  return json({ ok: true });
}
