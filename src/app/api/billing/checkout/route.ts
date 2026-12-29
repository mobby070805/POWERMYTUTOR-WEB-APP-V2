import type { NextRequest } from 'next/server';
import { OPEN_STATUSES, type Interval, type PlanId, planById } from '@/lib/plans';
import { billingFor } from '@/lib/server/access';
import { appOrigin, getSession, json, sameOrigin } from '@/lib/server/auth';
import { createCheckout, dodoConfigured, productId } from '@/lib/server/dodo';

export const dynamic = 'force-dynamic';

/** Starts a Dodo checkout for the chosen plan; the browser is sent to the returned URL. */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: 'Bad origin.' }, 403);
  const user = await getSession(req);
  if (!user) return json({ error: 'Sign in required.' }, 401);
  if (!user.emailVerified) return json({ error: 'Confirm your email first.' }, 403);
  if (!dodoConfigured()) return json({ error: 'Payments aren’t set up yet. Please try again shortly.' }, 503);

  const body = (await req.json().catch(() => ({}))) as { plan?: string; interval?: string };
  const plan = planById(body.plan)?.id as PlanId | undefined;
  const interval: Interval = body.interval === 'year' ? 'year' : 'month';
  if (!plan || !productId(plan, interval)) return json({ error: 'Choose a plan.' }, 400);

  const billing = await billingFor(user);
  if (OPEN_STATUSES.includes(billing.status)) return json({ error: 'You already have an active plan. Change it from Settings → Billing.' }, 409);

  const origin = appOrigin(req);
  try {
    const out = await createCheckout({
      plan,
      interval,
      extraBranches: 0,
      workspaceId: user.workspaceId,
      email: user.email,
      name: user.name,
      returnUrl: `${origin}/billing`,
      cancelUrl: `${origin}/billing?cancelled=1`,
    });
    if (!out.checkout_url) throw new Error('No checkout link returned.');
    return json({ url: out.checkout_url });
  } catch (e) {
    console.error('dodo checkout', e);
    return json({ error: 'Couldn’t open the payment page. Try again in a moment.' }, 502);
  }
}
