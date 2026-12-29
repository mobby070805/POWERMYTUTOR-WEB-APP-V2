import type { NextRequest } from 'next/server';
import { json, newId } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { ID } from '@/lib/server/appOwner';
import { type TStudent, requireTeacher, teacherBatches } from '@/lib/server/appTeacher';
import { ACTIVITIES, batchActivities, levelSets } from '@/lib/server/appActivities';
import { familiesOf, notify } from '@/lib/server/appNotify';

export const dynamic = 'force-dynamic';

/**
 * A teacher updates one student's progress in a level-based activity (music, karate, swimming…):
 *   { studentId, skillsDone: [skillId…] }                  ticks the skills of the level they're learning
 *   { studentId, skillsDone, complete: true }               completes that level → badge + certificate,
 *                                                           the parent is told, and the next level starts
 */
export async function POST(req: NextRequest) {
  const auth = await requireTeacher(req);
  if (auth.error) return auth.error;
  const ws = auth.user.workspaceId;
  const b = (await req.json().catch(() => null)) as { studentId?: string; skillsDone?: unknown; complete?: boolean } | null;
  const studentId = String(b?.studentId ?? '');
  if (!ID.test(studentId) || !Array.isArray(b?.skillsDone)) return json({ error: 'Something is missing. Please try again.' }, 400);
  const { query, tx } = await db();
  const { rows } = await query<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = 'students' and id = $2`, [ws, studentId]);
  const s = rows[0] ? ((typeof rows[0].data === 'string' ? JSON.parse(rows[0].data) : rows[0].data) as TStudent) : null;
  const batch = s ? (await teacherBatches(query, ws, auth.teacherId)).find((x) => x.id === s.batchId) : undefined;
  if (!s || !batch || s.status !== 'active') return json({ error: 'This student isn’t in your class.', status: 403 }, 403);
  const activity = (await batchActivities(ws, [batch.id]))[batch.id];
  if (ACTIVITIES[activity].marks) return json({ error: 'This class uses marks, not levels.' }, 400);
  const levels = (await levelSets(ws, [activity]))[activity] ?? [];
  if (!levels.length) return json({ error: 'No levels are set up for this activity.' }, 400);

  const out = await tx(async (q) => {
    const { rows: pr } = await q<{ level_index: number }>(`select level_index from app_progress where workspace_id = $1 and student_id = $2 and activity = $3`, [ws, studentId, activity]);
    const index = Math.min(Number(pr[0]?.level_index ?? 0), levels.length - 1);
    const done = pr[0] && Number(pr[0].level_index) >= levels.length; // already finished every level
    const lvl = levels[index];
    const valid = new Set(lvl.skills.map((k) => k.id));
    const skillsDone = [...new Set((b!.skillsDone as unknown[]).map(String))].filter((id) => valid.has(id));
    if (b?.complete && !done) {
      const next = index + 1;
      await q(
        `insert into app_progress (workspace_id, student_id, activity, level_index, skills_done, updated_at) values ($1, $2, $3, $4, '[]'::jsonb, now())
         on conflict (workspace_id, student_id, activity) do update set level_index = excluded.level_index, skills_done = '[]'::jsonb, updated_at = now()`,
        [ws, studentId, activity, next],
      );
      await q(`insert into app_awards (id, workspace_id, student_id, kind, title, detail, activity, given_by) values ($1, $2, $3, 'level', $4, $5, $6, $7)`, [
        newId('awd'), ws, studentId, lvl.name, `${ACTIVITIES[activity].label} · completed`, activity, auth.user.name,
      ]);
      return { completed: lvl.name, next: levels[next]?.name ?? null };
    }
    await q(
      `insert into app_progress (workspace_id, student_id, activity, level_index, skills_done, updated_at) values ($1, $2, $3, $4, $5::jsonb, now())
       on conflict (workspace_id, student_id, activity) do update set skills_done = excluded.skills_done, updated_at = now()`,
      [ws, studentId, activity, index, JSON.stringify(skillsDone)],
    );
    return { completed: null, next: null };
  });

  if (out.completed) {
    void familiesOf(ws, [studentId])
      .then((who) =>
        notify(ws, who, {
          kind: 'award',
          title: `${s.name} completed ${out.completed}! 🎉`,
          body: out.next ? `Now learning ${out.next}. The certificate is ready in the app.` : 'Every level is complete. The certificate is ready in the app.',
          url: '/family/marks',
          dedupe: `level:${studentId}:${activity}:${out.completed}`,
        }),
      )
      .catch(() => undefined);
  }
  return json({ ok: true, ...out });
}
