import type { NextRequest } from 'next/server';
import { OPEN_STATUSES, type Interval, type PlanId, planById } from '@/lib/plans';
import { billingFor } from '@/lib/server/access';
import { getSession, json, sameOrigin } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { applySubscription, branchAddonId, changePlan, getSubscription, productId } from '@/lib/server/dodo';

export const dynamic = 'force-dynamic';

/**
 * Changes the plan, billing period or number of extra branches on the existing subscription. Dodo
 * charges (or credits) the pro-rated difference to the saved payment method straight away.
 */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: 'Bad origin.' }, 403);
  const user = await getSession(req);
  if (!user) return json({ error: 'Sign in required.' }, 401);
  if (user.role !== 'owner') return json({ error: 'Only the account owner can change the plan.' }, 403);

  const { query } = await db();
  const { rows } = await query<{ s: string | null }>(`select dodo_subscription_id as s from workspaces where id = $1`, [user.workspaceId]);
  const subId = rows[0]?.s;
  const current = await billingFor(user);
  if (!subId || !OPEN_STATUSES.includes(current.status)) return json({ error: 'There’s no active subscription to change.' }, 409);

  const body = (await req.json().catch(() => ({}))) as { plan?: string; interval?: string; extraBranches?: number };
  const plan = (planById(body.plan)?.id ?? current.plan) as PlanId | null;
  const interval: Interval = body.interval === 'year' || body.interval === 'month' ? body.interval : (current.interval ?? 'month');
  const extraBranches = Math.max(0, Math.min(50, Math.floor(Number(body.extraBranches ?? current.extraBranches) || 0)));
  if (!plan || !productId(plan, interval)) return json({ error: 'That plan isn’t available.' }, 400);
  if (extraBranches > 0 && !branchAddonId(plan, interval)) return json({ error: 'Extra branches aren’t available yet.' }, 400);

  // Moving to a smaller plan mustn't strand data over its limits.
  const { rows: counts } = await query<{ students: number; centers: number }>(
    `select count(*) filter (where kind = 'students' and data->>'status' = 'active')::int as students,
            count(*) filter (where kind = 'centers')::int as centers
       from records where workspace_id = $1`,
    [user.workspaceId],
  );
  const limit = planById(plan)?.students;
  if (limit != null && counts[0].students > limit)
    return json({ error: `You have ${counts[0].students} active students — the ${planById(plan)!.name} plan allows ${limit}.` }, 400);
  if (counts[0].centers > 1 + extraBranches)
    return json({ error: `You have ${counts[0].centers} branches — keep at least ${counts[0].centers - 1} extra branch${counts[0].centers - 1 === 1 ? '' : 'es'}.` }, 400);

  try {
    await changePlan(subId, { plan, interval, extraBranches });
    await applySubscription(query, await getSubscription(subId), user.workspaceId);
  } catch (e) {
    console.error('dodo change plan', e);
    return json({ error: e instanceof Error && e.message ? `Couldn’t change the plan: ${e.message}` : 'Couldn’t change the plan.' }, 502);
  }
  return json({ billing: await billingFor(user) });
}
