import type { NextRequest } from 'next/server';
import { json } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { DATE, requireOwner } from '@/lib/server/appOwner';
import { offsetMinutes, regionOf } from '@/lib/server/appRegion';

export const dynamic = 'force-dynamic';

/**
 * Homework each teacher gave since ?from=YYYY-MM-DD (counts only; the Admin doesn't manage homework).
 * Attendance and marks come from the records the owner app already loads.
 */
export async function GET(req: NextRequest) {
  const auth = await requireOwner(req);
  if (auth.error) return auth.error;
  const from = req.nextUrl.searchParams.get('from') ?? '';
  if (!DATE.test(from)) return json({ error: 'Choose a start date.' }, 400);
  const { rows } = await (await db()).query<{ teacher_id: string; n: number }>(
    `select teacher_id, count(*)::int as n from app_homework where workspace_id = $1 and created_at >= ($2::date - make_interval(mins => $3::int)) group by teacher_id`,
    [auth.user.workspaceId, from, offsetMinutes(regionOf(auth.user.workspaceId).timeZone)],
  );
  return json({ homework: Object.fromEntries(rows.map((r) => [r.teacher_id, Number(r.n)])) });
}
