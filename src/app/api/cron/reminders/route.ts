import { timingSafeEqual } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { json } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { runPlanReminders } from '@/lib/server/planReminders';

export const dynamic = 'force-dynamic';

/**
 * Daily trial / plan reminder emails, for a scheduler (Railway cron) to call once a day:
 *   POST /api/cron/reminders   with header  Authorization: Bearer <CRON_SECRET>
 * Optional: the server also runs them by itself every 6 hours while awake. Each email is sent once.
 */
export async function POST(req: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  const got = Buffer.from(req.headers.get('authorization') ?? '');
  const want = Buffer.from(`Bearer ${secret ?? ''}`);
  if (!secret || got.length !== want.length || !timingSafeEqual(got, want)) return json({ error: 'Not allowed.' }, 401);
  const out = await runPlanReminders((await db()).query);
  return json(out);
}
