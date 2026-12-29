import type { NextRequest } from 'next/server';
import { billingFor, nextPath } from '@/lib/server/access';
import { getSession, json, sameOrigin } from '@/lib/server/auth';
import { startTrial } from '@/lib/server/trial';

export const dynamic = 'force-dynamic';

/** Website: start the 5-day free trial on the plan picked (same rule as the app). Body { plan }. */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: 'Bad origin.' }, 403);
  const user = await getSession(req);
  if (!user) return json({ error: 'Sign in required.' }, 401);
  if (!user.emailVerified) return json({ error: 'Confirm your email first.', gate: 'verify' }, 403);
  const billing = await billingFor(user);
  if (!billing.trial.available) return json({ error: billing.trial.active ? 'Your free trial is already running.' : 'Your free trial has already been used. Choose a plan to continue.' }, 409);
  const body = ((await req.json().catch(() => null)) ?? {}) as { plan?: string };
  const r = await startTrial(user.workspaceId, user.email, String(body.plan ?? ''));
  if ('error' in r) return json({ error: r.error }, 409);
  return json({ ok: true, endsAt: r.endsAt, billing: await billingFor(user), next: await nextPath(user) });
}
