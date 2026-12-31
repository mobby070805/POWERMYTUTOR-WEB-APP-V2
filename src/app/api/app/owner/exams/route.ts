import type { NextRequest } from 'next/server';
import { json, newId } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { DATE, ID, getRecord, requireOwner, upsertRecord } from '@/lib/server/appOwner';
import { ACTIVITIES, batchActivities, getAcademy } from '@/lib/server/appActivities';
import { PE, readSchool } from '@/lib/server/appSchool';
import { academicYearFor } from '@/lib/format';

export const dynamic = 'force-dynamic';

/**
 * The Admin's exams in the phone app, saved exactly like the website's (records kind 'exams' / 'marks').
 *   { action: 'create', batchIds, subjectId | subjectName, name, date, maxMarks, term?, kind?, groupId? }
 *       one exam per class (the website's exam belongs to one class); schools also give term and kind
 *   { action: 'marks', examId, batchId, entries: [{ studentId, marks | null, absent }] }
 *   { action: 'delete', id }   → the exam and its marks (same as deleting it on the website)
 */
interface Batch { id: string; centerId: string; classId: string }
interface Exam { id: string; centerId: string; classId: string; batchIds: string[]; maxMarks: number }
interface Student { id: string; batchId: string; status: string }

const parse = <T,>(d: unknown) => (typeof d === 'string' ? JSON.parse(d) : d) as T;

/** A school's exam: which term it counts for ({ term, kind }), for the website's exam form. */
export async function GET(req: NextRequest) {
  const auth = await requireOwner(req);
  if (auth.error) return auth.error;
  const examId = req.nextUrl.searchParams.get('examId') ?? '';
  if (!ID.test(examId)) return json({ meta: null });
  const { query } = await db();
  const { rows } = await query<{ term: string; kind: string }>(`select term, kind from app_exam_meta where workspace_id = $1 and exam_id = $2`, [auth.user.workspaceId, examId]);
  return json({ meta: rows[0] ? { term: rows[0].term, kind: rows[0].kind === 'term' ? 'term' : 'test' } : null });
}

export async function POST(req: NextRequest) {
  const auth = await requireOwner(req);
  if (auth.error) return auth.error;
  const ws = auth.user.workspaceId;
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const action = String(b?.action ?? '');
  const { tx } = await db();

  if (action === 'create') {
    const batchIds = Array.isArray(b?.batchIds) ? [...new Set((b!.batchIds as unknown[]).map(String))] : [];
    const subjectId = String(b?.subjectId ?? '');
    const subjectName = String(b?.subjectName ?? '').trim().slice(0, 60);
    const name = String(b?.name ?? '').trim().slice(0, 80);
    const date = String(b?.date ?? '');
    const maxMarks = Math.round(Number(b?.maxMarks));
    if (!ID.test(subjectId) && !subjectName) return json({ error: 'Choose or type the subject.' }, 400);
    if (!batchIds.length || !batchIds.every((x) => ID.test(x))) return json({ error: 'Choose at least one batch.' }, 400);
    if (!name) return json({ error: 'Give the exam a name, e.g. Maths test 1.' }, 400);
    if (!DATE.test(date)) return json({ error: 'Choose the exam date.' }, 400);
    if (!Number.isInteger(maxMarks) || maxMarks < 1 || maxMarks > 1000) return json({ error: 'Max marks must be between 1 and 1000.' }, 400);
    const school = await readSchool(ws);
    const term = String(b?.term ?? '');
    const kind = b?.kind === 'term' ? 'term' : 'test';
    // Exam type (the website's "group", e.g. Unit test): optional, must belong to the exam's branch.
    const groupId = String(b?.groupId ?? '');
    if (groupId && !ID.test(groupId)) return json({ error: 'Exam type not found.' }, 404);
    if (school && !school.terms.includes(term)) return json({ error: 'Choose the term.' }, 400);
    const academy = await getAcademy(ws);
    const acts = await batchActivities(ws, batchIds, academy);
    const out = await tx(async (q) => {
      const picked: Batch[] = [];
      for (const id of batchIds) {
        const x = await getRecord<Batch>(q, ws, 'batches', id);
        if (!x) return { error: 'A batch was not found. Pull down to refresh.', status: 404 };
        if (!school && !ACTIVITIES[acts[id]]?.marks) return { error: 'This batch uses levels and skills, not exams.', status: 400 };
        picked.push(x);
      }
      const ids: string[] = [];
      const byCenter = new Map<string, Batch[]>();
      for (const x of picked) byCenter.set(x.centerId, [...(byCenter.get(x.centerId) ?? []), x]);
      for (const [centerId, inCenter] of byCenter) {
        // The subject in this branch: the chosen one, one with the same name, or (typed) a new one.
        let sid = '';
        let sname = subjectName;
        if (ID.test(subjectId)) {
          const sub = await getRecord<{ id: string; centerId: string; name: string }>(q, ws, 'subjects', subjectId);
          if (!sub) return { error: 'Subject not found.', status: 404 };
          sname = sub.name;
          if (sub.centerId === centerId) sid = sub.id;
        }
        if (school && sname === PE) return { error: 'PE gets a grade each term (PE grades), not an exam.', status: 400 };
        if (!sid) {
          const { rows } = await q<{ id: string }>(`select id from records where workspace_id = $1 and kind = 'subjects' and center_id = $2 and lower(data->>'name') = lower($3)`, [ws, centerId, sname]);
          sid = rows[0]?.id ?? '';
          if (!sid) {
            sid = newId('sub');
            await upsertRecord(q, ws, 'subjects', sid, centerId, { id: sid, centerId, name: sname, code: sname.replace(/[^A-Za-z]/g, '').slice(0, 4).toUpperCase() || 'SUB', description: '' });
          }
        }
        let gid = '';
        if (groupId) {
          const g = await getRecord<{ id: string; centerId: string; status?: string }>(q, ws, 'groups', groupId);
          if (!g) return { error: 'Exam type not found.', status: 404 };
          if (g.centerId === centerId) gid = g.id;
        }
        const byClass = new Map<string, Batch[]>();
        for (const x of inCenter) byClass.set(x.classId, [...(byClass.get(x.classId) ?? []), x]);
        for (const [classId, list] of byClass) {
          const id = newId('exm');
          await upsertRecord(q, ws, 'exams', id, centerId, { id, centerId, academicYear: academicYearFor(date), name, date, classId, batchIds: list.map((x) => x.id), subjectId: sid, syllabus: '', maxMarks, groupId: gid });
          if (school) await q(`insert into app_exam_meta (workspace_id, exam_id, term, kind, created_by) values ($1, $2, $3, $4, 'owner')`, [ws, id, term, kind]);
          ids.push(id);
        }
      }
      return { ids };
    });
    if ('error' in out) return json({ error: out.error }, out.status);
    return json({ ok: true, ids: out.ids });
  }

  // The website's exam form (schools): set which term the exam counts for. Term exams add up to the term result.
  if (action === 'meta') {
    const examId = String(b?.examId ?? '');
    const term = String(b?.term ?? '');
    const kind = b?.kind === 'term' ? 'term' : 'test';
    const school = await readSchool(ws);
    if (!school) return json({ error: 'Only schools use terms.' }, 400);
    if (!ID.test(examId)) return json({ error: 'Exam not found.' }, 404);
    if (!school.terms.includes(term)) return json({ error: 'Choose the term.' }, 400);
    await tx((q) => q(`insert into app_exam_meta (workspace_id, exam_id, term, kind, created_by) values ($1, $2, $3, $4, 'owner')
      on conflict (workspace_id, exam_id) do update set term = excluded.term, kind = excluded.kind`, [ws, examId, term, kind]));
    return json({ ok: true });
  }

  if (action === 'marks') {
    const examId = String(b?.examId ?? '');
    const batchId = String(b?.batchId ?? '');
    const entries = Array.isArray(b?.entries) ? (b!.entries as { studentId?: unknown; marks?: unknown; absent?: unknown }[]) : null;
    if (!ID.test(examId) || !ID.test(batchId) || !entries || entries.length > 500) return json({ error: 'Something is missing. Please try again.' }, 400);
    const out = await tx(async (q) => {
      const exam = await getRecord<Exam>(q, ws, 'exams', examId);
      const batch = await getRecord<Batch>(q, ws, 'batches', batchId);
      if (!exam || !batch || batch.classId !== exam.classId || (exam.batchIds.length && !exam.batchIds.includes(batchId))) return { error: 'This batch doesn’t sit this exam.', status: 400 };
      const { rows: st } = await q<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = 'students' and data->>'batchId' = $2`, [ws, batchId]);
      const roster = new Set(st.map((r) => parse<Student>(r.data)).filter((s) => s.status === 'active').map((s) => s.id));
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

  if (action === 'delete') {
    const id = String(b?.id ?? '');
    if (!ID.test(id)) return json({ error: 'Exam not found.' }, 404);
    const out = await tx(async (q) => {
      if (!(await getRecord<Exam>(q, ws, 'exams', id))) return { error: 'Exam not found.', status: 404 };
      await q(`delete from records where workspace_id = $1 and kind = 'marks' and data->>'examId' = $2`, [ws, id]);
      await q(`delete from records where workspace_id = $1 and kind = 'exams' and id = $2`, [ws, id]);
      await q(`delete from app_exam_meta where workspace_id = $1 and exam_id = $2`, [ws, id]);
      await q(`update workspaces set updated_at = now(), last_active_at = now() where id = $1`, [ws]);
      return { ok: true };
    });
    if ('error' in out) return json({ error: out.error }, out.status);
    return json({ ok: true });
  }

  return json({ error: 'Unknown action.' }, 400);
}
