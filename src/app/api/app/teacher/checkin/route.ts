import type { NextRequest } from 'next/server';
import { json } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { todayIso } from '@/lib/server/appOwner';
import { requireTeacher } from '@/lib/server/appTeacher';

export const dynamic = 'force-dynamic';

/** The teacher taps Check in / Check out: { action: 'in' | 'out' }. One record per teacher per day. */
export async function POST(req: NextRequest) {
  const auth = await requireTeacher(req);
  if (auth.error) return auth.error;
  const ws = auth.user.workspaceId;
  const b = (await req.json().catch(() => null)) as { action?: string } | null;
  const day = todayIso(ws);
  const { query } = await db();
  const { rows } = await query<{ in_at: string | null; out_at: string | null }>(
    `select in_at, out_at from app_staff_attendance where workspace_id = $1 and teacher_id = $2 and day = $3`,
    [ws, auth.teacherId, day],
  );
  const cur = rows[0];
  if (b?.action === 'in') {
    if (cur?.in_at) return json({ error: 'You already checked in today.' }, 409);
    await query(
      `insert into app_staff_attendance (workspace_id, teacher_id, day, in_at, source) values ($1, $2, $3, now(), 'app')
       on conflict (workspace_id, teacher_id, day) do update set in_at = now()`,
      [ws, auth.teacherId, day],
    );
    return json({ ok: true });
  }
  if (b?.action === 'out') {
    if (!cur?.in_at) return json({ error: 'Check in first.' }, 409);
    await query(`update app_staff_attendance set out_at = now() where workspace_id = $1 and teacher_id = $2 and day = $3`, [ws, auth.teacherId, day]);
    return json({ ok: true });
  }
  return json({ error: 'Unknown action.' }, 400);
}
