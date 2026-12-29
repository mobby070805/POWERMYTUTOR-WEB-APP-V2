import type { NextRequest } from 'next/server';
import { json, newId } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { DATE, ID, getRecord, upsertRecord } from '@/lib/server/appOwner';
import { requireTeacher, subjectTeacherOf, teacherBatches, teachingBatches } from '@/lib/server/appTeacher';
import { ACTIVITIES, batchActivities, getAcademy } from '@/lib/server/appActivities';
import { PE, readSchool } from '@/lib/server/appSchool';
import { academicYearFor } from '@/lib/format';

export const dynamic = 'force-dynamic';

/**
 * Schools: a teacher creates an exam for their own subject in their own sections.
 *   { subjectId, batchIds: [...], term, kind: 'term' | 'test', name, date, maxMarks }
 * Saved as the website's exam record (one per class); the term and type are kept app-side.
 * Allowed in a section when the teacher teaches that subject there, or is its class teacher and nobody
 * else teaches it.
 */
export async function POST(req: NextRequest) {
  const auth = await requireTeacher(req);
  if (auth.error) return auth.error;
  const ws = auth.user.workspaceId;
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  // { action: 'kind', examId, kind } → the teacher who made the exam switches it: class test ⇄ term exam.
  if (b?.action === 'kind') {
    const examId = String(b.examId ?? '');
    const k = b.kind === 'term' ? 'term' : 'test';
    const { query } = await db();
    const { rows } = await query(`update app_exam_meta set kind = $4 where workspace_id = $1 and exam_id = $2 and created_by = $3 returning exam_id`, [ws, examId, auth.teacherId, k]);
    if (!rows.length) return json({ error: 'Only the teacher who created this exam can change it.' }, 403);
    return json({ ok: true });
  }
  const subjectId = String(b?.subjectId ?? '');
  const batchIds = Array.isArray(b?.batchIds) ? [...new Set((b.batchIds as unknown[]).map(String))] : [];
  const term = String(b?.term ?? '').trim();
  const kind = b?.kind === 'term' ? 'term' : 'test';
  const name = String(b?.name ?? '').trim().slice(0, 80);
  const date = String(b?.date ?? '');
  const maxMarks = Math.round(Number(b?.maxMarks));

  const school = await readSchool(ws);
  if (!school) {
    // Tuition centres and other marks-based academies: the batch's teacher makes an exam for their own
    // batches. The subject is picked, or typed (then created like the website's "Add subject").
    const subjectName = String(b?.subjectName ?? '').trim().slice(0, 60);
    if (!ID.test(subjectId) && !subjectName) return json({ error: 'Choose or type the subject.' }, 400);
    if (!batchIds.length) return json({ error: 'Choose at least one batch.' }, 400);
    if (!name) return json({ error: 'Give the exam a name, e.g. Maths test 1.' }, 400);
    if (!DATE.test(date)) return json({ error: 'Choose the exam date.' }, 400);
    if (!Number.isInteger(maxMarks) || maxMarks < 1 || maxMarks > 1000) return json({ error: 'Max marks must be between 1 and 1000.' }, 400);
    const academy = await getAcademy(ws);
    const acts = await batchActivities(ws, batchIds, academy);
    const { tx } = await db();
    const out = await tx(async (q) => {
      const own = await teacherBatches(q, ws, auth.teacherId);
      const picked = own.filter((x) => batchIds.includes(x.id));
      if (picked.length !== batchIds.length) return { error: 'Choose only your own batches.', status: 403 };
      if (picked.some((x) => !ACTIVITIES[acts[x.id]]?.marks)) return { error: 'This batch uses levels and skills, not exams.', status: 400 };
      const ids: string[] = [];
      const byCenter = new Map<string, typeof picked>();
      for (const x of picked) byCenter.set(x.centerId, [...(byCenter.get(x.centerId) ?? []), x]);
      for (const [centerId, inCenter] of byCenter) {
        // The subject in this branch: the chosen one, or one with the typed name, or a new one.
        let sid = '';
        if (ID.test(subjectId)) {
          const sub = await getRecord<{ id: string; centerId: string; name: string }>(q, ws, 'subjects', subjectId);
          if (!sub) return { error: 'Subject not found.', status: 404 };
          sid = sub.centerId === centerId ? sub.id : '';
          if (!sid) {
            const { rows } = await q<{ id: string }>(`select id from records where workspace_id = $1 and kind = 'subjects' and center_id = $2 and lower(data->>'name') = lower($3)`, [ws, centerId, sub.name]);
            sid = rows[0]?.id ?? '';
          }
        }
        const nameToUse = subjectName || (sid ? '' : 'Subject');
        if (!sid) {
          const { rows } = await q<{ id: string }>(`select id from records where workspace_id = $1 and kind = 'subjects' and center_id = $2 and lower(data->>'name') = lower($3)`, [ws, centerId, nameToUse]);
          sid = rows[0]?.id ?? '';
          if (!sid) {
            sid = newId('sub');
            await upsertRecord(q, ws, 'subjects', sid, centerId, { id: sid, centerId, name: nameToUse, code: nameToUse.replace(/[^A-Za-z]/g, '').slice(0, 4).toUpperCase() || 'SUB', description: '' });
          }
        }
        const byClass = new Map<string, typeof picked>();
        for (const x of inCenter) byClass.set(x.classId, [...(byClass.get(x.classId) ?? []), x]);
        for (const [classId, list] of byClass) {
          const id = newId('exm');
          await upsertRecord(q, ws, 'exams', id, centerId, { id, centerId, academicYear: academicYearFor(date), name, date, classId, batchIds: list.map((x) => x.id), subjectId: sid, syllabus: '', maxMarks, groupId: '' });
          ids.push(id);
        }
      }
      return { ids };
    });
    if ('error' in out) return json({ error: out.error }, out.status);
    return json({ ok: true, ids: out.ids });
  }
  if (!ID.test(subjectId)) return json({ error: 'Choose the subject.' }, 400);
  if (!batchIds.length) return json({ error: 'Choose at least one section.' }, 400);
  if (!school.terms.includes(term)) return json({ error: 'Choose the term.' }, 400);
  if (!name) return json({ error: 'Give the exam a name, e.g. Term 1 Maths.' }, 400);
  if (!DATE.test(date)) return json({ error: 'Choose the exam date.' }, 400);
  if (!Number.isInteger(maxMarks) || maxMarks < 1 || maxMarks > 1000) return json({ error: 'Max marks must be between 1 and 1000.' }, 400);

  const { tx } = await db();
  const out = await tx(async (q) => {
    const subject = await getRecord<{ id: string; name: string }>(q, ws, 'subjects', subjectId);
    if (!subject) return { error: 'Subject not found.', status: 404 };
    if (subject.name === PE) return { error: 'PE is graded A–E in “PE grades”, not with an exam.', status: 400 };
    const { batches } = await teachingBatches(q, ws, auth.teacherId);
    const picked = batches.filter((x) => batchIds.includes(x.id));
    if (picked.length !== batchIds.length) return { error: 'Choose only your own sections.', status: 403 };
    for (const x of picked) {
      const who = await subjectTeacherOf(q, ws, x.id, subjectId);
      const ok = who ? who === auth.teacherId : x.teacherId === auth.teacherId;
      if (!ok) return { error: `You don’t teach ${subject.name} in one of these sections.`, status: 403 };
    }
    // One exam per class (the website's exam belongs to one class), listing the chosen sections.
    const byClass = new Map<string, typeof picked>();
    for (const x of picked) byClass.set(x.classId, [...(byClass.get(x.classId) ?? []), x]);
    const ids: string[] = [];
    for (const [classId, list] of byClass) {
      const id = newId('exm');
      const centerId = list[0].centerId;
      await upsertRecord(q, ws, 'exams', id, centerId, { id, centerId, academicYear: academicYearFor(date), name, date, classId, batchIds: list.map((x) => x.id), subjectId, syllabus: '', maxMarks, groupId: '' });
      await q(`insert into app_exam_meta (workspace_id, exam_id, term, kind, created_by) values ($1, $2, $3, $4, $5)`, [ws, id, term, kind, auth.teacherId]);
      ids.push(id);
    }
    return { ids };
  });
  if ('error' in out) return json({ error: out.error }, out.status);
  return json({ ok: true, ids: out.ids });
}
