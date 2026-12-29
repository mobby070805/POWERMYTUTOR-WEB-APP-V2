import type { NextRequest } from 'next/server';
import { json } from '@/lib/server/auth';
import { notifierTick } from '@/lib/server/appNotify';

export const dynamic = 'force-dynamic';

/**
 * TEST ONLY: runs the timed notifications now, as if it were ?date=YYYY-MM-DD&time=HH:MM (India time).
 * Same guards as the dev seed: never in production, never with a real database, only from this PC.
 */
export async function POST(req: NextRequest) {
  if (process.env.NODE_ENV === 'production' || process.env.DATABASE_URL || process.env.APP_DEV_SEED !== 'true') {
    return json({ error: 'Not found.' }, 404);
  }
  const host = (req.headers.get('host') ?? '').split(':')[0];
  if (!['localhost', '127.0.0.1'].includes(host)) return json({ error: 'Run this from the PC itself.' }, 403);
  const date = req.nextUrl.searchParams.get('date') ?? '';
  const time = req.nextUrl.searchParams.get('time') ?? '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return json({ error: 'Give ?date=YYYY-MM-DD&time=HH:MM' }, 400);
  await notifierTick({ date, hhmm: time });
  return json({ ok: true });
}
