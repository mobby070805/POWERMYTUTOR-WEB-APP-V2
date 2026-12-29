import type { NextRequest } from 'next/server';
import { json } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { requireOwner } from '@/lib/server/appOwner';
import { ACTIVITIES, batchActivities, getAcademy, levelSets, progressOf } from '@/lib/server/appActivities';

export const dynamic = 'force-dynamic';

/** Admin: every student's level, belt or grade and badges (the levels page), the same data the phone app shows. */
export async function GET(req: NextRequest) {
  const auth = await requireOwner(req);
  if (auth.error) return auth.error;
  const ws = auth.user.workspaceId;
  const { query } = await db();
  const { rows: recs } = await query<{ kind: string; id: string }>(
    `select kind, data->>'id' as id from records where workspace_id = $1 and kind in ('students', 'batches')`,
    [ws],
  );
  const studentIds = recs.filter((r) => r.kind === 'students').map((r) => r.id);
  const batchIds = recs.filter((r) => r.kind === 'batches').map((r) => r.id);
  const academy = await getAcademy(ws);
  const { rows: awards } = await query<{ id: string; student_id: string; kind: string; title: string; created_at: string }>(
    `select id, student_id, kind, title, created_at from app_awards where workspace_id = $1 order by created_at desc limit 2000`,
    [ws],
  );
  return json({
    activities: academy.activities,
    labels: Object.fromEntries(academy.activities.map((a) => [a, a === 'other' && academy.other ? academy.other : ACTIVITIES[a].label])),
    activityOf: await batchActivities(ws, batchIds, academy),
    levels: await levelSets(ws, academy.activities),
    progress: await progressOf(ws, studentIds),
    awards: awards.map((a) => ({ id: a.id, studentId: a.student_id, kind: a.kind, title: a.title, at: new Date(a.created_at).toISOString() })),
  });
}
