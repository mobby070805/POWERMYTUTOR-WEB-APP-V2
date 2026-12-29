import type { NextRequest } from 'next/server';
import { json } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { ID } from '@/lib/server/appOwner';
import { requireTeacher, subjectTeacherOf, teachingBatches } from '@/lib/server/appTeacher';
import { PE, gradesFor, readSchool } from '@/lib/server/appSchool';
import { familiesOf, notify } from '@/lib/server/appNotify';

export const dynamic = 'force-dynamic';

const parse = <T,>(d: unknown) => (typeof d === 'string' ? JSON.parse(d) : d) as T;

/**
 * Schools, per section and term:
 *   { action: 'pe', batchId, term, grades: { studentId: { grade: 'A'…'E' | '', remark } } }   PE teacher
 *   { action: 'remarks', batchId, term, remarks: { studentId: text } }                       class teacher
 *   { action: 'publish' | 'unpublish', batchId, term }                                        class teacher
 */
export async function POST(req: NextRequest) {
  const auth = await requireTeacher(req);
  if (auth.error) return auth.error;
  const ws = auth.user.workspaceId;
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const action = String(b?.action ?? '');
  const batchId = String(b?.batchId ?? '');
  const term = String(b?.term ?? '');
  const school = await readSchool(ws);
  if (!school) return json({ error: 'Term results are for schools.' }, 400);
  if (!ID.test(batchId) || !school.terms.includes(term)) return json({ error: 'Choose the section and term.' }, 400);

  const { tx } = await db();
  const out = await tx(async (q) => {
    const { batches, roles } = await teachingBatches(q, ws, auth.teacherId);
    const batch = batches.find((x) => x.id === batchId);
    if (!batch) return { error: 'This section isn’t yours.', status: 403 };
    const { rows: st } = await q<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = 'students' and data->>'batchId' = $2`, [ws, batchId]);
    const roster = st.map((r) => parse<{ id: string; status: string }>(r.data)).filter((s) => s.status === 'active').map((s) => s.id);
    const inRoster = new Set(roster);

    if (action === 'pe') {
      const { rows: pe } = await q<{ id: string }>(`select id from records where workspace_id = $1 and kind = 'subjects' and center_id = $2 and data->>'name' = $3`, [ws, batch.centerId, PE]);
      const who = pe[0] ? await subjectTeacherOf(q, ws, batchId, pe[0].id) : null;
      const ok = who ? who === auth.teacherId : roles[batchId].classTeacher;
      if (!ok) return { error: 'Only the PE teacher of this section can give PE grades.', status: 403 };
      const grades = (b?.grades && typeof b.grades === 'object' ? b.grades : {}) as Record<string, { grade?: unknown; remark?: unknown }>;
      for (const [sid, g] of Object.entries(grades)) {
        if (!inRoster.has(sid)) return { error: 'The class list changed. Pull down to refresh and try again.', status: 409 };
        const grade = String(g?.grade ?? '');
        const remark = String(g?.remark ?? '').trim().slice(0, 140);
        if (!grade) {
          await q(`delete from app_pe_grades where workspace_id = $1 and student_id = $2 and term = $3`, [ws, sid, term]);
          continue;
        }
        const allowed = gradesFor(ws);
        if (!allowed.includes(grade)) return { error: `Grades are ${allowed.slice(0, -1).join(', ')} or ${allowed[allowed.length - 1]}.`, status: 400 };
        await q(
          `insert into app_pe_grades (workspace_id, student_id, term, grade, remark, teacher_id, updated_at) values ($1, $2, $3, $4, $5, $6, now())
           on conflict (workspace_id, student_id, term) do update set grade = excluded.grade, remark = excluded.remark, teacher_id = excluded.teacher_id, updated_at = now()`,
          [ws, sid, term, grade, remark, auth.teacherId],
        );
      }
      return { ok: true };
    }

    if (!roles[batchId].classTeacher) return { error: 'Only the class teacher can do this.', status: 403 };

    if (action === 'remarks') {
      const remarks = (b?.remarks && typeof b.remarks === 'object' ? b.remarks : {}) as Record<string, unknown>;
      for (const [sid, text] of Object.entries(remarks)) {
        if (!inRoster.has(sid)) return { error: 'The class list changed. Pull down to refresh and try again.', status: 409 };
        const remark = String(text ?? '').trim().slice(0, 300);
        await q(
          `insert into app_term_remarks (workspace_id, student_id, term, remark, teacher_id, updated_at) values ($1, $2, $3, $4, $5, now())
           on conflict (workspace_id, student_id, term) do update set remark = excluded.remark, teacher_id = excluded.teacher_id, updated_at = now()`,
          [ws, sid, term, remark, auth.teacherId],
        );
      }
      return { ok: true };
    }
    if (action === 'publish') {
      await q(
        `insert into app_term_publish (workspace_id, batch_id, term, published_at, published_by) values ($1, $2, $3, now(), $4)
         on conflict (workspace_id, batch_id, term) do update set published_at = now(), published_by = excluded.published_by`,
        [ws, batchId, term, auth.teacherId],
      );
      return { ok: true, publish: roster };
    }
    if (action === 'unpublish') {
      await q(`delete from app_term_publish where workspace_id = $1 and batch_id = $2 and term = $3`, [ws, batchId, term]);
      return { ok: true };
    }
    return { error: 'Unknown action.', status: 400 };
  });
  if ('error' in out) return json({ error: out.error }, out.status);
  if ('publish' in out && out.publish) {
    const ids = out.publish;
    void familiesOf(ws, ids)
      .then((who) => notify(ws, who, { kind: 'result', title: `${term} result is out`, body: 'Tap to see the marks, grades and report card.', url: '/family/marks', dedupe: `term:${batchId}:${term}` }))
      .catch(() => undefined);
  }
  return json({ ok: true });
}
