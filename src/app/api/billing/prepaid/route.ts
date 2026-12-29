import type { NextRequest } from 'next/server';
import { OPEN_STATUSES, type Interval, type PlanId, planById } from '@/lib/plans';
import { billingFor } from '@/lib/server/access';
import { appOrigin, getSession, json, sameOrigin } from '@/lib/server/auth';
import { prepaidHistory, prepaidProduct, startPrepaid } from '@/lib/server/prepaid';

export const dynamic = 'force-dynamic';

/** Payments made by hand, newest first (Settings → Billing). */
export async function GET(req: NextRequest) {
  const user = await getSession(req);
  if (!user) return json({ error: 'Sign in required.' }, 401);
  return json({ payments: await prepaidHistory(user.workspaceId) });
}

/** Opens Dodo's payment page for 1 month or 1 year of a plan; the browser is sent to the returned URL. */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: 'Bad origin.' }, 403);
  const user = await getSession(req);
  if (!user) return json({ error: 'Sign in required.' }, 401);
  if (!user.emailVerified) return json({ error: 'Confirm your email first.' }, 403);
  const body = (await req.json().catch(() => ({}))) as { plan?: string; interval?: string };
  const plan = planById(body.plan)?.id as PlanId | undefined;
  const interval: Interval = body.interval === 'year' ? 'year' : 'month';
  if (!plan || !prepaidProduct(plan, interval)) return json({ error: 'Choose a plan.' }, 400);
  const billing = await billingFor(user);
  if (billing.complimentary) return json({ error: 'Your account is free. Nothing to pay.' }, 409);
  if (OPEN_STATUSES.includes(billing.status) && !billing.prepaid?.active) return json({ error: 'You already have a plan that renews by itself.' }, 409);
  const origin = appOrigin(req);
  try {
    const url = await startPrepaid({
      workspaceId: user.workspaceId,
      userId: user.id,
      email: user.email,
      name: user.name,
      plan,
      interval,
      returnUrl: `${origin}/billing?prepaid=1`,
      cancelUrl: `${origin}/billing?cancelled=1`,
    });
    return json({ url });
  } catch (e) {
    console.error('prepaid checkout', (e as Error).message);
    return json({ error: 'Couldn’t open the payment page. Try again in a moment.' }, 502);
  }
}
