import type { NextRequest } from 'next/server';
import { json } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { ID, getRecord, upsertRecord } from '@/lib/server/appOwner';
import { type TExam, type TStudent, canEnterMarks, requireTeacher, teachingBatches } from '@/lib/server/appTeacher';

export const dynamic = 'force-dynamic';

/**
 * Saves marks for one exam and one of the teacher's batches:
 *   { examId, batchId, entries: [{ studentId, marks: number | null, absent: boolean }] }
 * Each mark is its own record (id "examId:studentId"), the same as the website. Remarks are kept.
 */
export async function POST(req: NextRequest) {
  const auth = await requireTeacher(req);
  if (auth.error) return auth.error;
  const ws = auth.user.workspaceId;
  const b = (await req.json().catch(() => null)) as { examId?: string; batchId?: string; entries?: unknown } | null;
  const examId = String(b?.examId ?? '');
  const batchId = String(b?.batchId ?? '');
  const entries = Array.isArray(b?.entries) ? (b.entries as { studentId?: unknown; marks?: unknown; absent?: unknown }[]) : null;
  if (!ID.test(examId) || !ID.test(batchId) || !entries || entries.length > 500) return json({ error: 'Something is missing. Please try again.' }, 400);

  const { tx } = await db();
  const out = await tx(async (q) => {
    const batch = (await teachingBatches(q, ws, auth.teacherId)).batches.find((x) => x.id === batchId);
    const exam = await getRecord<TExam>(q, ws, 'exams', examId);
    // Subject teachers enter their own subject; the class teacher only when no subject teacher is set.
    if (!batch || !exam || !(await canEnterMarks(q, ws, auth.teacherId, batch, exam))) return { error: 'Only this subject’s teacher can enter these marks.', status: 403 };
    const { rows: st } = await q<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = 'students' and data->>'batchId' = $2`, [ws, batchId]);
    const roster = new Set(
      st.map((r) => (typeof r.data === 'string' ? JSON.parse(r.data) : r.data) as TStudent).filter((s) => s.status === 'active').map((s) => s.id),
    );
    const clean: { studentId: string; marks: number | null; absent: boolean }[] = [];
    for (const e of entries) {
      const studentId = String(e.studentId ?? '');
      if (!roster.has(studentId)) return { error: 'The class list changed. Pull down to refresh and try again.', status: 409 };
      const absent = e.absent === true;
      const marks = absent || e.marks === null || e.marks === '' || e.marks === undefined ? null : Number(e.marks);
      if (marks !== null && (!Number.isFinite(marks) || marks < 0 || marks > exam.maxMarks)) return { error: `Marks must be between 0 and ${exam.maxMarks}.`, status: 400 };
      clean.push({ studentId, marks: marks === null ? null : Math.round(marks * 100) / 100, absent });
    }
    for (const c of clean) {
      const id = `${examId}:${c.studentId}`;
      const old = await getRecord<{ remarks?: string }>(q, ws, 'marks', id);
      await upsertRecord(q, ws, 'marks', id, exam.centerId ?? null, { examId, studentId: c.studentId, marks: c.marks, absent: c.absent, remarks: old?.remarks ?? '' });
    }
    return { saved: clean.length };
  });
  if ('error' in out) return json({ error: out.error }, out.status);
  return json({ ok: true, saved: out.saved });
}
