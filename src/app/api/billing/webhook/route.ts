import type { NextRequest } from 'next/server';
import { json } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { type DodoSubscription, applySubscription, dodoConfigured, getSubscription, verifyWebhook } from '@/lib/server/dodo';

export const dynamic = 'force-dynamic';

/**
 * Dodo → us: subscription created, renewed, failed, cancelled… Signed (Standard Webhooks) and
 * de-duplicated by webhook-id. The body only tells us *which* subscription changed; its state is
 * re-read from Dodo so a stale or out-of-order event can't grant or remove access by mistake.
 */
export async function POST(req: NextRequest) {
  const body = await req.text();
  if (body.length > 256 * 1024 || !verifyWebhook(req.headers, body)) return json({ error: 'Bad signature.' }, 401);

  const event = JSON.parse(body) as { type?: string; data?: Partial<DodoSubscription> & { payload_type?: string } };
  const type = String(event.type ?? '');
  const { query } = await db();
  const { rows } = await query(`insert into webhook_events (id, type) values ($1, $2) on conflict (id) do nothing returning id`, [
    req.headers.get('webhook-id'),
    type,
  ]);
  if (!rows.length) return json({ ok: true, duplicate: true });

  if (type.startsWith('subscription.') && event.data?.subscription_id) {
    try {
      const sub = dodoConfigured() ? await getSubscription(event.data.subscription_id) : (event.data as DodoSubscription);
      const applied = await applySubscription(query, sub);
      if (!applied) console.warn('dodo webhook: no workspace for', sub.subscription_id);
    } catch (e) {
      // Let Dodo retry: forget the event id so the retry isn't treated as a duplicate.
      await query(`delete from webhook_events where id = $1`, [req.headers.get('webhook-id')]);
      console.error('dodo webhook', e);
      return json({ error: 'Try again.' }, 500);
    }
  }
  return json({ ok: true });
}
