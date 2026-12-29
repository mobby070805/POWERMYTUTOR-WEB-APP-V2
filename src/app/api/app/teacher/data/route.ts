import type { NextRequest } from 'next/server';
import { json } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { instituteName } from '@/lib/server/appAuth';
import { todayIso } from '@/lib/server/appOwner';
import { requireTeacher, teacherData } from '@/lib/server/appTeacher';
import { fileInfos } from '@/lib/server/appFiles';
import { examMeta, readSchool } from '@/lib/server/appSchool';
import { getBranding } from '@/lib/server/appBranding';
import { salaries, salaryPayments, staffDays } from '@/lib/server/appStaff';
import { ACTIVITIES, batchActivities, getAcademy, levelSets, progressOf } from '@/lib/server/appActivities';
import { localToday } from '@/lib/server/appRegion';

export const dynamic = 'force-dynamic';

/** Everything the signed-in teacher's screens show: their batches, students, attendance, exams and the Admin's announcements. */
export async function GET(req: NextRequest) {
  const auth = await requireTeacher(req);
  if (auth.error) return auth.error;
  const ws = auth.user.workspaceId;
  const data = await teacherData(ws, auth.teacherId);
  const centerIds = data.centers.map((c) => c.id);
  const { query } = await db();
  // Homework for the teacher's classes: the last 90 days, plus anything still due.
  const { rows: hw } = await query<{ id: string; batch_id: string; teacher_id: string; subject_id: string; title: string; body: string; due_on: string; file_ids: unknown; done_ids: unknown; created_at: string }>(
    `select id, batch_id, teacher_id, subject_id, title, body, due_on, file_ids, done_ids, created_at from app_homework
      where workspace_id = $1 and batch_id = any($2) and (created_at > now() - interval '90 days' or due_on >= $3)
      order by created_at desc limit 200`,
    [ws, data.batches.map((b) => b.id), todayIso(ws)],
  );
  const arr = (v: unknown) => ((typeof v === 'string' ? JSON.parse(v) : v) as string[]) ?? [];
  const files = await fileInfos(query, ws, hw.flatMap((h) => arr(h.file_ids)));
  const { rows: notices } = await query<{ id: string; title: string; body: string; created_at: string; created_by: string; file_ids: unknown }>(
    `select id, title, body, created_at, created_by, file_ids from app_notices
      where workspace_id = $1 and audience in ('teachers', 'all') and (center_id is null or center_id = any($2))
      order by created_at desc limit 50`,
    [ws, centerIds],
  );
  const nfiles = await fileInfos(query, ws, notices.flatMap((n) => arr(n.file_ids)));
  // What each of the teacher's classes is (tuition, karate, swimming…), its levels, and the students' progress.
  const academy = await getAcademy(ws);
  const activityOf = await batchActivities(ws, data.batches.map((b) => b.id), academy);
  const acts = [...new Set(Object.values(activityOf))];
  const levels = await levelSets(ws, acts);
  const progress = await progressOf(ws, data.students.map((s) => s.id));
  const myStudents = new Set(data.students.map((s) => s.id));
  const { rows: ev } = await query<{ id: string; kind: string; title: string; event_date: string; place: string; student_ids: unknown; results: unknown }>(
    `select id, kind, title, event_date, place, student_ids, results from app_events where workspace_id = $1 order by event_date desc limit 100`,
    [ws],
  );
  const events = ev
    .map((e) => ({ id: e.id, kind: e.kind, title: e.title, date: e.event_date, place: e.place, studentIds: arr(e.student_ids).filter((id) => myStudents.has(id)), results: (typeof e.results === 'string' ? JSON.parse(e.results) : e.results) as Record<string, string> }))
    .filter((e) => e.studentIds.length);
  const { rows: gal } = await query<{ id: string; batch_id: string; caption: string; file_ids: unknown; created_at: string }>(
    `select id, batch_id, caption, file_ids, created_at from app_gallery where workspace_id = $1 and batch_id = any($2) order by created_at desc limit 60`,
    [ws, data.batches.map((b) => b.id)],
  );
  const gfiles = await fileInfos(query, ws, gal.flatMap((g) => arr(g.file_ids)));
  // Notices this teacher sent to their own sections' parents (class teacher).
  const own = data.batches.filter((b) => data.roles[b.id]?.classTeacher).map((b) => b.id);
  const { rows: sent } = own.length
    ? await query<{ id: string; batch_id: string; title: string; body: string; file_ids: unknown; created_at: string }>(
        `select id, batch_id, title, body, file_ids, created_at from app_notices where workspace_id = $1 and batch_id = any($2) order by created_at desc limit 50`,
        [ws, own],
      )
    : { rows: [] };
  const sfiles = await fileInfos(query, ws, sent.flatMap((n) => arr(n.file_ids)));
  // Schools: terms, grade bands, which exams are term exams, PE grades, remarks and published terms.
  const school = await readSchool(ws);
  let schoolBlock: Record<string, unknown> | null = null;
  if (school) {
    const sids = data.students.map((s) => s.id);
    const meta = await examMeta(query, ws, data.exams.map((e) => e.id));
    const { rows: pe } = await query<{ student_id: string; term: string; grade: string; remark: string }>(
      `select student_id, term, grade, remark from app_pe_grades where workspace_id = $1 and student_id = any($2)`, [ws, sids]);
    const { rows: rm } = await query<{ student_id: string; term: string; remark: string }>(
      `select student_id, term, remark from app_term_remarks where workspace_id = $1 and student_id = any($2)`, [ws, sids]);
    const { rows: pub } = await query<{ batch_id: string; term: string; published_at: string }>(
      `select batch_id, term, published_at from app_term_publish where workspace_id = $1 and batch_id = any($2)`, [ws, data.batches.map((b) => b.id)]);
    const centerSubjects = await query<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = 'subjects' and center_id = any($2)`, [ws, centerIds]);
    // Sections where this teacher gives PE grades: they teach PE there, or they're the class teacher and nobody does.
    const subj = centerSubjects.rows.map((r) => (typeof r.data === 'string' ? JSON.parse(r.data) : r.data) as { id: string; name: string; centerId: string });
    const peIds = new Set(subj.filter((x) => x.name === 'Physical Education').map((x) => x.id));
    const { rows: peT } = await query<{ batch_id: string; teacher_id: string }>(
      `select batch_id, teacher_id from app_subject_teachers where workspace_id = $1 and batch_id = any($2) and subject_id = any($3)`,
      [ws, data.batches.map((b) => b.id), [...peIds]],
    );
    const peWho = new Map(peT.map((r) => [r.batch_id, r.teacher_id]));
    const peBatchIds = data.batches.filter((b) => (peWho.has(b.id) ? peWho.get(b.id) === auth.teacherId : data.roles[b.id]?.classTeacher)).map((b) => b.id);
    schoolBlock = {
      peBatchIds,
      terms: school.terms,
      gradeBands: school.gradeBands,
      order: school.subjects,
      subjects: centerSubjects.rows.map((r) => (typeof r.data === 'string' ? JSON.parse(r.data) : r.data) as { id: string; name: string; centerId: string }).map((x) => ({ id: x.id, name: x.name, centerId: x.centerId })),
      examMeta: Object.fromEntries([...meta.entries()].map(([id, m]) => [id, { term: m.term, kind: m.kind, mine: m.createdBy === auth.teacherId }])),
      peGrades: pe.map((r) => ({ studentId: r.student_id, term: r.term, grade: r.grade, remark: r.remark })),
      remarks: rm.map((r) => ({ studentId: r.student_id, term: r.term, remark: r.remark })),
      published: pub.map((r) => ({ batchId: r.batch_id, term: r.term, at: new Date(r.published_at).toISOString() })),
    };
  }
  // Every subject of the teacher's branches (to pick one for a new exam).
  const { rows: subjRows } = await query<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = 'subjects' and center_id = any($2)`, [ws, centerIds]);
  const allSubjects = subjRows.map((r) => (typeof r.data === 'string' ? JSON.parse(r.data) : r.data) as { id: string; name: string; centerId: string }).map((x) => ({ id: x.id, name: x.name, centerId: x.centerId }));
  // The teacher's own check-ins (about 2 months), salary and payslips.
  const fromDay = new Date(Date.parse(`${localToday(ws)}T00:00:00Z`) - 62 * 86400_000).toISOString().slice(0, 10);
  const work = {
    days: await staffDays(query, ws, fromDay, auth.teacherId),
    monthly: (await salaries(query, ws))[auth.teacherId] ?? 0,
    payslips: await salaryPayments(query, ws, auth.teacherId),
  };
  return json({
    branding: await getBranding(query, ws),
    work,
    allSubjects,
    school: schoolBlock,
    institute: { id: ws, name: await instituteName(ws) },
    sentNotices: sent.map((n) => ({ id: n.id, batchId: n.batch_id, title: n.title, body: n.body, files: arr(n.file_ids).map((id) => sfiles.get(id)).filter(Boolean), at: new Date(n.created_at).toISOString() })),
    today: todayIso(ws),
    ...data,
    login: auth.user.login,
    activityOf,
    activities: Object.fromEntries(acts.map((a) => [a, { label: a === 'other' && academy.other ? academy.other : ACTIVITIES[a].label, marks: ACTIVITIES[a].marks }])),
    levels,
    progress,
    events,
    gallery: gal.map((g) => ({ id: g.id, batchId: g.batch_id, caption: g.caption, files: arr(g.file_ids).map((id) => gfiles.get(id)).filter(Boolean), at: new Date(g.created_at).toISOString() })),
    homework: hw.map((h) => ({
      id: h.id, batchId: h.batch_id, subjectId: h.subject_id || '', mine: h.teacher_id === auth.teacherId, title: h.title, body: h.body, dueOn: h.due_on, doneIds: arr(h.done_ids),
      files: arr(h.file_ids).map((id) => files.get(id)).filter(Boolean),
      at: new Date(h.created_at).toISOString(),
    })),
    notices: notices.map((n) => ({ id: n.id, title: n.title, body: n.body, by: n.created_by, files: arr(n.file_ids).map((id) => nfiles.get(id)).filter(Boolean), at: new Date(n.created_at).toISOString() })),
  });
}
