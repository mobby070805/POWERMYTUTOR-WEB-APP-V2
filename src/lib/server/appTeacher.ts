/**
 * Teacher side of the mobile app (server only).
 *
 * A teacher sees and changes ONLY their own batches (batch.teacherId = their teacher record), inside
 * their own institute (taken from the sign-in, never from the request). Attendance and marks are
 * written to the same records, in the same shape, as the website's teacher screen.
 * Fees, other teachers and settings are never sent to a teacher.
 */
import type { NextRequest } from 'next/server';
import { json } from './auth';
import { type Query, db } from './db';
import { type AppUser, requireAppRole } from './appAuth';
import { instituteClosed } from './appOwner';

export interface TBatch { id: string; centerId: string; classId: string; name: string; teacherId: string; weekdays: number[]; startTime: string; endTime: string; startDate?: string; endDate?: string; subjectIds: string[]; room?: string }
export interface TStudent { id: string; centerId: string; code: string; name: string; classId: string; batchId: string; rollNumber: string; parentName: string; parentPhone: string; status: string; joinedOn: string }
export interface TExam { id: string; centerId: string; name: string; date: string; classId: string; batchIds: string[]; subjectId: string; maxMarks: number; groupId?: string }

const parse = <T>(d: unknown) => (typeof d === 'string' ? JSON.parse(d) : d) as T;

/** Signed-in teacher whose institute is open, plus their teacher record id. */
export async function requireTeacher(req: NextRequest): Promise<{ user: AppUser; teacherId: string; error?: undefined } | { error: Response }> {
  const auth = await requireAppRole(req, ['teacher']);
  if (!auth.user) return { error: auth.error as Response };
  const teacherId = String(auth.user.links.teacherId ?? '');
  if (!teacherId) return { error: json({ error: 'This login isn’t linked to a teacher. Please contact your institute.' }, 403) };
  const closed = await instituteClosed(auth.user.workspaceId);
  if (closed) return { error: closed };
  return { user: auth.user, teacherId };
}

async function list<T>(q: Query, ws: string, kind: string) {
  const { rows } = await q<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = $2`, [ws, kind]);
  return rows.map((r) => parse<T>(r.data));
}

/** Batches the teacher is the CLASS teacher of (the website's batch teacher): attendance, levels, gallery. */
export async function teacherBatches(q: Query, ws: string, teacherId: string) {
  const { rows } = await q<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = 'batches' and data->>'teacherId' = $2`, [ws, teacherId]);
  return rows.map((r) => parse<TBatch>(r.data));
}

/** Schools: batchId → the subjects this teacher teaches there. */
export async function subjectRoles(q: Query, ws: string, teacherId: string) {
  const { rows } = await q<{ batch_id: string; subject_id: string }>(`select batch_id, subject_id from app_subject_teachers where workspace_id = $1 and teacher_id = $2`, [ws, teacherId]);
  const out = new Map<string, string[]>();
  for (const r of rows) out.set(r.batch_id, [...(out.get(r.batch_id) ?? []), r.subject_id]);
  return out;
}

/** Every batch the teacher teaches in (as class teacher or subject teacher), with their role in each. */
export async function teachingBatches(q: Query, ws: string, teacherId: string) {
  const own = await teacherBatches(q, ws, teacherId);
  const subs = await subjectRoles(q, ws, teacherId);
  const extraIds = [...subs.keys()].filter((id) => !own.some((b) => b.id === id));
  const { rows } = extraIds.length
    ? await q<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = 'batches' and id = any($2)`, [ws, extraIds])
    : { rows: [] as { data: unknown }[] };
  const batches = [...own, ...rows.map((r) => parse<TBatch>(r.data))];
  const roles: Record<string, { classTeacher: boolean; subjectIds: string[] }> = {};
  for (const b of batches) roles[b.id] = { classTeacher: b.teacherId === teacherId, subjectIds: subs.get(b.id) ?? [] };
  return { batches, roles };
}

/** Who teaches a subject in a batch (schools), or null. */
export async function subjectTeacherOf(q: Query, ws: string, batchId: string, subjectId: string) {
  const { rows } = await q<{ teacher_id: string }>(`select teacher_id from app_subject_teachers where workspace_id = $1 and batch_id = $2 and subject_id = $3`, [ws, batchId, subjectId]);
  return rows[0]?.teacher_id ?? null;
}

/**
 * May this teacher enter marks for this exam in this batch? The subject's teacher may; the class teacher
 * may too when no subject teacher is set for it (so academies without subject teachers work as before).
 */
export async function canEnterMarks(q: Query, ws: string, teacherId: string, batch: TBatch, exam: TExam) {
  if (!examsFor([exam], [batch]).length) return false;
  const who = await subjectTeacherOf(q, ws, batch.id, exam.subjectId);
  if (who) return who === teacherId;
  return batch.teacherId === teacherId;
}

/** Exams any of these batches sit (an exam with no batches listed is for every batch of its class). */
export function examsFor(exams: TExam[], batches: TBatch[]) {
  return exams.filter((e) => batches.some((b) => b.classId === e.classId && (!e.batchIds?.length || e.batchIds.includes(b.id))));
}

/** Everything one teacher's screens need, and nothing more. */
export async function teacherData(ws: string, teacherId: string) {
  const { query: q } = await db();
  const { batches, roles } = await teachingBatches(q, ws, teacherId);
  const batchIds = new Set(batches.map((b) => b.id));
  const [teachers, centers, classes, subjects, students, attendance, exams, marks] = await Promise.all([
    list<{ id: string; name: string; centerId: string; phone?: string; email?: string; designation?: string; subjectIds?: string[] }>(q, ws, 'teachers'),
    list<{ id: string; name: string; phone?: string; gradingScale?: Record<string, number> }>(q, ws, 'centers'),
    list<{ id: string; name: string; order?: number }>(q, ws, 'classes'),
    list<{ id: string; name: string }>(q, ws, 'subjects'),
    list<TStudent>(q, ws, 'students'),
    list<{ id: string; batchId: string; date: string; absentIds: string[] }>(q, ws, 'attendance'),
    list<TExam>(q, ws, 'exams'),
    list<{ examId: string; studentId: string; marks: number | null; absent: boolean; remarks?: string }>(q, ws, 'marks'),
  ]);
  const me = teachers.find((t) => t.id === teacherId);
  const myStudents = students.filter((s) => batchIds.has(s.batchId) && s.status === 'active');
  const studentIds = new Set(myStudents.map((s) => s.id));
  // Class teacher: every exam of the section (subject marks are view-only unless no subject teacher is set).
  // Subject teacher only: exams of their own subjects.
  const myExams = exams.filter((e) => batches.some((b) => examsFor([e], [b]).length && (roles[b.id].classTeacher || roles[b.id].subjectIds.includes(e.subjectId))));
  const { rows: st } = await q<{ batch_id: string; subject_id: string; teacher_id: string }>(
    `select batch_id, subject_id, teacher_id from app_subject_teachers where workspace_id = $1 and batch_id = any($2)`,
    [ws, batches.map((b) => b.id)],
  );
  const subjectTeacher = new Map(st.map((r) => [`${r.batch_id}:${r.subject_id}`, r.teacher_id]));
  /** examId → the batches where this teacher may enter its marks. */
  const editable: Record<string, string[]> = {};
  for (const e of myExams) {
    editable[e.id] = batches
      .filter((b) => examsFor([e], [b]).length)
      .filter((b) => {
        const who = subjectTeacher.get(`${b.id}:${e.subjectId}`);
        return who ? who === teacherId : b.teacherId === teacherId;
      })
      .map((b) => b.id);
  }
  const examIds = new Set(myExams.map((e) => e.id));
  const classIds = new Set(batches.map((b) => b.classId));
  const subjectIds = new Set([...batches.flatMap((b) => b.subjectIds ?? []), ...myExams.map((e) => e.subjectId), ...(me?.subjectIds ?? []), ...Object.values(roles).flatMap((r) => r.subjectIds)]);
  const centerIds = new Set(batches.map((b) => b.centerId).concat(me?.centerId ?? []));
  return {
    teacher: { id: teacherId, name: me?.name ?? '', designation: me?.designation ?? '', phone: me?.phone ?? '', email: me?.email ?? '', centerId: me?.centerId ?? '', subjectIds: me?.subjectIds ?? [] },
    centers: centers.filter((c) => centerIds.has(c.id)).map((c) => ({ id: c.id, name: c.name, phone: c.phone ?? '', gradingScale: c.gradingScale ?? null })),
    classes: classes.filter((c) => classIds.has(c.id)).map((c) => ({ id: c.id, name: c.name })),
    subjects: subjects.filter((s) => subjectIds.has(s.id)).map((s) => ({ id: s.id, name: s.name })),
    batches,
    /** batchId → { classTeacher, subjectIds } (schools: class teacher and / or subject teacher). */
    roles,
    editable,
    // Only what a teacher needs about a student: no fees, no addresses.
    students: myStudents.map((s) => ({
      id: s.id, code: s.code, name: s.name, batchId: s.batchId, classId: s.classId, rollNumber: s.rollNumber,
      parentName: s.parentName, parentPhone: s.parentPhone, joinedOn: s.joinedOn,
    })),
    attendance: attendance.filter((a) => batchIds.has(a.batchId)).map((a) => ({ id: a.id, batchId: a.batchId, date: a.date, absentIds: a.absentIds.filter((id) => studentIds.has(id)) })),
    exams: myExams.map((e) => ({ id: e.id, name: e.name, date: e.date, classId: e.classId, batchIds: e.batchIds ?? [], subjectId: e.subjectId, maxMarks: e.maxMarks })),
    marks: marks.filter((m) => examIds.has(m.examId) && studentIds.has(m.studentId)),
  };
}
