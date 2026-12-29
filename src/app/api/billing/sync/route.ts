import type { NextRequest } from 'next/server';
import { billingFor } from '@/lib/server/access';
import { getSession, json, sameOrigin } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { applySubscription, dodoConfigured, getSubscription } from '@/lib/server/dodo';

export const dynamic = 'force-dynamic';

/**
 * Called by /billing when Dodo sends the customer back (?subscription_id=…), so access opens
 * without waiting for the webhook. The subscription is re-read from Dodo and must belong to this
 * workspace — the query string itself proves nothing.
 */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: 'Bad origin.' }, 403);
  const user = await getSession(req);
  if (!user) return json({ error: 'Sign in required.' }, 401);
  const body = (await req.json().catch(() => ({}))) as { subscriptionId?: string };
  let id = String(body.subscriptionId ?? '').trim();
  if (!id) {
    const { rows } = await (await db()).query<{ s: string | null }>(`select dodo_subscription_id as s from workspaces where id = $1`, [user.workspaceId]);
    id = rows[0]?.s ?? '';
  }
  if (id && dodoConfigured() && /^[\w-]{1,80}$/.test(id)) {
    try {
      const sub = await getSubscription(id);
      await applySubscription((await db()).query, sub, user.workspaceId);
    } catch (e) {
      console.error('dodo sync', e);
    }
  }
  return json({ billing: await billingFor(user) });
}
