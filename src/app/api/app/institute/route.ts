import type { NextRequest } from 'next/server';
import { json } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { appAllowAttempt, appAttemptCount, instituteName } from '@/lib/server/appAuth';

export const dynamic = 'force-dynamic';

// Wrong codes from everyone together. The per-address limit below can be dodged by faking the
// address, so this one doesn't look at addresses: past this many wrong codes in 15 minutes,
// every code lookup waits until the window ends. Real users almost never type a wrong code.
const ALL_MISSES = 'code-miss:all';
const MAX_ALL_MISSES = 200;

/** Teacher / parent sign-in, step 1: which institute does this code belong to? Returns its name only. */
export async function GET(req: NextRequest) {
  const code = (req.nextUrl.searchParams.get('code') ?? '').trim().toUpperCase();
  if (!/^[A-Z0-9]{4,12}$/.test(code)) return json({ error: 'Enter the code your institute gave you.' }, 400);
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'local';
  if (!(await appAllowAttempt(`code-ip:${ip}`, 30))) return json({ error: 'Too many tries. Please wait 15 minutes.' }, 429);
  if ((await appAttemptCount(ALL_MISSES)) >= MAX_ALL_MISSES) return json({ error: 'Too many tries right now. Please wait a few minutes and try again.' }, 429);
  const { rows } = await (await db()).query<{ workspace_id: string }>(`select workspace_id from app_institute_codes where code = $1`, [code]);
  if (!rows[0]) {
    await appAllowAttempt(ALL_MISSES, MAX_ALL_MISSES);
    return json({ error: 'No institute has this code. Check it with your institute.' }, 404);
  }
  return json({ code, name: await instituteName(rows[0].workspace_id) });
}
