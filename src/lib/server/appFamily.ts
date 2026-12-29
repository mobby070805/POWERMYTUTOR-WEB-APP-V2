/**
 * Student / Parent side of the mobile app (server only).
 *
 * One login per child (app_accounts role 'family', links.studentIds). A family sees ONLY that child:
 * their class times, their own attendance, homework for their class, their own marks (with rank, but
 * never other children's names or marks), their own fees, and notices for families. Read-only.
 */
import type { NextRequest } from 'next/server';
import { json } from './auth';
import { db } from './db';
import { type AppUser, requireAppRole } from './appAuth';
import { instituteClosed, todayIso } from './appOwner';
import { fileInfos } from './appFiles';
import { feePayments, feeTerms } from './appFees';
import { teamDetails, teams, teamsOf } from './appTeams';
import { getBranding } from './appBranding';
import { examMeta, publishedTerms, readSchool, termResult } from './appSchool';
import { ACTIVITIES, batchActivities, getAcademy, isActivity, levelSets, progressOf } from './appActivities';

const parse = <T>(d: unknown) => (typeof d === 'string' ? JSON.parse(d) : d) as T;

export async function requireFamily(req: NextRequest): Promise<{ user: AppUser; studentId: string; error?: undefined } | { error: Response }> {
  const auth = await requireAppRole(req, ['family']);
  if (!auth.user) return { error: auth.error as Response };
  const ids = Array.isArray(auth.user.links.studentIds) ? (auth.user.links.studentIds as unknown[]).map(String) : [];
  if (!ids[0]) return { error: json({ error: 'This login isn’t linked to a student. Please contact your institute.' }, 403) };
  const closed = await instituteClosed(auth.user.workspaceId);
  if (closed) return { error: closed };
  return { user: auth.user, studentId: ids[0] };
}

async function one<T>(ws: string, kind: string, id: string) {
  const { rows } = await (await db()).query<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = $2 and id = $3`, [ws, kind, id]);
  return rows[0] ? parse<T>(rows[0].data) : null;
}
async function where<T>(ws: string, kind: string, field: string, value: string) {
  const { rows } = await (await db()).query<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = $2 and data->>$3 = $4`, [ws, kind, field, value]);
  return rows.map((r) => parse<T>(r.data));
}

export async function familyData(ws: string, studentId: string) {
  const { query } = await db();
  type S = { id: string; centerId: string; code: string; name: string; classId: string; batchId: string; rollNumber: string; parentName: string; parentPhone: string; parentEmail: string; status: string; joinedOn: string };
  const s = await one<S>(ws, 'students', studentId);
  if (!s) return null;
  type B = { id: string; name: string; classId: string; teacherId: string; weekdays: number[]; startTime: string; endTime: string; startDate?: string; endDate?: string; room?: string; mode?: string; subjectIds?: string[] };
  const [center, cls, batch] = await Promise.all([
    one<{ id: string; name: string; phone: string; email: string; address: string; city: string; billing?: { upiId?: string; note?: string }; gradingScale?: Record<string, number> }>(ws, 'centers', s.centerId),
    one<{ id: string; name: string }>(ws, 'classes', s.classId),
    s.batchId ? one<B>(ws, 'batches', s.batchId) : Promise.resolve(null),
  ]);
  const teacher = batch?.teacherId ? await one<{ id: string; name: string; phone: string; designation?: string }>(ws, 'teachers', batch.teacherId) : null;
  const subjects = await where<{ id: string; name: string }>(ws, 'subjects', 'centerId', s.centerId);
  const subjectName = new Map(subjects.map((x) => [x.id, x.name]));

  // Attendance: only whether THIS child was present, never the other children.
  const sessions = s.batchId ? await where<{ date: string; absentIds: string[] }>(ws, 'attendance', 'batchId', s.batchId) : [];
  const attendance = sessions
    .filter((a) => !s.joinedOn || a.date >= s.joinedOn)
    .map((a) => ({ date: a.date, present: !a.absentIds.includes(s.id) }))
    .sort((a, b) => b.date.localeCompare(a.date));

  // Exams this child sat, with their mark, and their rank among everyone who sat the same exam.
  type E = { id: string; name: string; date: string; classId: string; batchIds?: string[]; subjectId: string; maxMarks: number };
  type M = { examId: string; studentId: string; marks: number | null; absent: boolean; remarks?: string };
  const myMarks = await where<M>(ws, 'marks', 'studentId', s.id);
  const results = [];
  for (const m of myMarks) {
    if (!m.absent && m.marks == null) continue;
    const e = await one<E>(ws, 'exams', m.examId);
    if (!e) continue;
    const all = (await where<M>(ws, 'marks', 'examId', e.id)).filter((x) => !x.absent && x.marks != null).map((x) => Number(x.marks));
    const rank = m.absent || m.marks == null ? null : all.filter((x) => x > Number(m.marks)).length + 1;
    results.push({
      examId: e.id, name: e.name, date: e.date, subject: subjectName.get(e.subjectId) ?? '', maxMarks: e.maxMarks,
      marks: m.absent ? null : m.marks, absent: m.absent, remarks: m.remarks ?? '', rank, of: all.length,
      highest: all.length ? Math.max(...all) : null, average: all.length ? Math.round((all.reduce((n, x) => n + x, 0) / all.length) * 10) / 10 : null,
    });
  }
  results.sort((a, b) => b.date.localeCompare(a.date));

  // Schools: a TERM exam stays hidden until the class teacher publishes that term's result; class tests
  // show at once. Published terms come with the full term result (subjects, total, %, grade, PE, remark).
  const school = await readSchool(ws);
  let schoolBlock: Record<string, unknown> | null = null;
  let shown = results as (typeof results[number] & { kind?: string; term?: string })[];
  if (school) {
    const meta = await examMeta(query, ws, results.map((r) => r.examId));
    const published = s.batchId ? await publishedTerms(query, ws, s.batchId) : new Map<string, string>();
    shown = results
      .map((r) => ({ ...r, kind: meta.get(r.examId)?.kind, term: meta.get(r.examId)?.term }))
      .filter((r) => r.kind !== 'term' || published.has(r.term ?? ''));
    const terms = [];
    for (const term of school.terms) {
      if (!published.has(term)) continue;
      terms.push({ ...(await termResult(query, ws, { id: s.id, classId: s.classId, batchId: s.batchId, centerId: s.centerId }, term, school.gradeBands, school.subjects)), publishedAt: published.get(term) });
    }
    // The child's sports teams: coach, practice attendance, level, matches with their result, fitness tests.
    const myTeams = (await teams(query, ws)).filter((t) => t.active);
    const inTeams = new Set(await teamsOf(query, ws, s.id));
    const mine = myTeams.filter((t) => inTeams.has(t.id));
    const det = await teamDetails(query, ws, mine.map((t) => t.id));
    const sportsTeams = [];
    for (const t of mine) {
      const coach = t.coachId ? await one<{ name: string; phone?: string }>(ws, 'teachers', t.coachId) : null;
      const sessions = det.attendance.filter((x) => x.teamId === t.id);
      const levels = isActivity(t.sport) ? (await levelSets(ws, [t.sport]))[t.sport] ?? [] : [];
      const p = (await progressOf(ws, [s.id])).find((x) => x.activity === t.sport);
      const idx = p?.level ?? 0;
      sportsTeams.push({
        id: t.id, name: t.name, sport: isActivity(t.sport) ? ACTIVITIES[t.sport].label : t.sport, coach: coach?.name ?? '', coachPhone: coach?.phone ?? '',
        weekdays: t.weekdays, startTime: t.startTime,
        practice: { held: sessions.length, present: sessions.filter((x) => !x.absentIds.includes(s.id)).length },
        level: levels.length ? { name: levels[Math.min(idx, levels.length - 1)].name, finished: idx >= levels.length, done: (p?.skillsDone ?? []).length, total: levels[Math.min(idx, levels.length - 1)].skills.length } : null,
        matches: det.matches.filter((m) => m.teamId === t.id && m.studentIds.includes(s.id)).map((m) => ({ id: m.id, title: m.title, date: m.date, place: m.place, result: m.results[s.id] ?? null })),
        fitness: det.fitness.filter((f) => f.teamId === t.id && f.studentId === s.id).map((f) => ({ test: f.test, value: f.value, unit: f.unit, date: f.date })),
      });
    }
    schoolBlock = { board: school.board, terms: school.terms, gradeBands: school.gradeBands, termResults: terms, sportsTeams };
  }
  const upcoming = (await where<E>(ws, 'exams', 'classId', s.classId))
    .filter((e) => e.date >= todayIso(ws) && (!e.batchIds?.length || e.batchIds.includes(s.batchId)))
    .map((e) => ({ id: e.id, name: e.name, date: e.date, subject: subjectName.get(e.subjectId) ?? '', maxMarks: e.maxMarks }))
    .sort((a, b) => a.date.localeCompare(b.date));

  // Fees: this child's invoices only (not cancelled ones).
  type I = { id: string; number: string; month: string; issuedOn: string; dueOn: string; items: { label: string; amount: number }[]; total: number; status: string; paidOn?: string; method?: string; reference?: string };
  const invoices = (await where<I>(ws, 'invoices', 'studentId', s.id))
    .filter((i) => i.status !== 'void')
    .map((i) => ({ id: i.id, number: i.number, month: i.month, issuedOn: i.issuedOn, dueOn: i.dueOn, items: i.items, total: i.total, status: i.status, paidOn: i.paidOn ?? null, method: i.method ?? null, reference: i.reference ?? null, term: null as string | null, paid: 0, balance: 0, payments: [] as Awaited<ReturnType<typeof feePayments>> }))
    .sort((a, b) => b.month.localeCompare(a.month) || b.issuedOn.localeCompare(a.issuedOn));

  // Term of each bill and part payments (each a receipt): paid so far and the balance.
  {
    const terms = await feeTerms(query, ws);
    const pays = await feePayments(query, ws, invoices.map((i) => i.id));
    for (const inv of invoices) {
      inv.term = terms.get(inv.id) ?? null;
      inv.payments = pays.filter((p) => p.invoiceId === inv.id);
      inv.paid = inv.payments.length ? inv.payments.reduce((n, p) => n + p.amount, 0) : inv.status === 'paid' ? inv.total : 0;
      inv.balance = Math.max(0, Math.round((inv.total - inv.paid) * 100) / 100);
    }
  }
  // Homework for the child's class, with attachments and whether the teacher ticked it as done.
  const { rows: hw } = s.batchId
    ? await query<{ id: string; subject_id: string; title: string; body: string; due_on: string; file_ids: unknown; done_ids: unknown; created_at: string }>(
        `select id, subject_id, title, body, due_on, file_ids, done_ids, created_at from app_homework where workspace_id = $1 and batch_id = $2 and (created_at > now() - interval '90 days' or due_on >= $3) order by created_at desc limit 100`,
        [ws, s.batchId, todayIso(ws)],
      )
    : { rows: [] };
  const arr = (v: unknown) => (parse<string[]>(v) ?? []).map(String);
  const files = await fileInfos(query, ws, hw.flatMap((h) => arr(h.file_ids)));

  const { rows: notices } = await query<{ id: string; title: string; body: string; created_by: string; created_at: string; file_ids: unknown }>(
    `select id, title, body, created_by, created_at, file_ids from app_notices where workspace_id = $1 and audience in ('families', 'all') and (center_id is null or center_id = $2) and (batch_id is null or batch_id = $3) order by created_at desc limit 50`,
    [ws, s.centerId, s.batchId],
  );

  const nfiles = await fileInfos(query, ws, notices.flatMap((n) => arr(n.file_ids)));
  // The child's activity (tuition = marks; others = levels, skills and badges), events and class gallery.
  const academy = await getAcademy(ws);
  const activity = s.batchId ? (await batchActivities(ws, [s.batchId], academy))[s.batchId] : academy.activities[0];
  const levels = (await levelSets(ws, [activity]))[activity] ?? [];
  const prog = (await progressOf(ws, [s.id])).find((p) => p.activity === activity) ?? null;
  const { rows: aw } = await query<{ id: string; kind: string; title: string; detail: string; given_by: string; created_at: string }>(
    `select id, kind, title, detail, given_by, created_at from app_awards where workspace_id = $1 and student_id = $2 order by created_at desc limit 100`,
    [ws, s.id],
  );
  const { rows: ev } = await query<{ id: string; kind: string; title: string; event_date: string; place: string; results: unknown }>(
    `select id, kind, title, event_date, place, results from app_events where workspace_id = $1 and student_ids @> $2::jsonb order by event_date desc limit 50`,
    [ws, JSON.stringify([s.id])],
  );
  const { rows: gal } = s.batchId
    ? await query<{ id: string; caption: string; file_ids: unknown; created_at: string }>(
        `select id, caption, file_ids, created_at from app_gallery where workspace_id = $1 and batch_id = $2 order by created_at desc limit 60`,
        [ws, s.batchId],
      )
    : { rows: [] };
  const gfiles = await fileInfos(query, ws, gal.flatMap((g) => arr(g.file_ids)));
  return {
    activity: { key: activity, label: activity === 'other' && academy.other ? academy.other : ACTIVITIES[activity].label, marks: ACTIVITIES[activity].marks },
    levels,
    progress: prog ? { level: prog.level, skillsDone: prog.skillsDone } : { level: 0, skillsDone: [] },
    awards: aw.map((a) => ({ id: a.id, kind: a.kind, title: a.title, detail: a.detail, by: a.given_by, at: new Date(a.created_at).toISOString() })),
    events: ev.map((e) => ({ id: e.id, kind: e.kind, title: e.title, date: e.event_date, place: e.place, result: (parse<Record<string, string>>(e.results) ?? {})[s.id] ?? null })),
    gallery: gal.map((g) => ({ id: g.id, caption: g.caption, files: arr(g.file_ids).map((id) => gfiles.get(id)).filter(Boolean), at: new Date(g.created_at).toISOString() })),
    student: { id: s.id, code: s.code, name: s.name, rollNumber: s.rollNumber, parentName: s.parentName, parentPhone: s.parentPhone, parentEmail: s.parentEmail, joinedOn: s.joinedOn, active: s.status === 'active' },
    center: center ? { name: center.name, phone: center.phone ?? '', email: center.email ?? '', address: [center.address, center.city].filter(Boolean).join(', '), upiId: center.billing?.upiId ?? '', note: center.billing?.note ?? '', gradingScale: center.gradingScale ?? null } : null,
    className: cls?.name ?? '',
    batch: batch
      ? { name: batch.name, weekdays: batch.weekdays, startTime: batch.startTime, endTime: batch.endTime, startDate: batch.startDate ?? '', endDate: batch.endDate ?? '', room: batch.room ?? '', mode: batch.mode ?? '', subjects: (batch.subjectIds ?? []).map((id) => subjectName.get(id)).filter(Boolean) }
      : null,
    teacher: teacher ? { name: teacher.name, phone: teacher.phone ?? '', designation: teacher.designation ?? '' } : null,
    attendance,
    branding: await getBranding(query, ws),
    results: shown,
    school: schoolBlock,
    upcoming,
    invoices,
    homework: hw.map((h) => ({
      id: h.id, subject: subjectName.get(h.subject_id) ?? '', title: h.title, body: h.body, dueOn: h.due_on, done: arr(h.done_ids).includes(s.id),
      files: arr(h.file_ids).map((id) => files.get(id)).filter(Boolean), at: new Date(h.created_at).toISOString(),
    })),
    notices: notices.map((n) => ({ id: n.id, title: n.title, body: n.body, by: n.created_by, files: arr(n.file_ids).map((id) => nfiles.get(id)).filter(Boolean), at: new Date(n.created_at).toISOString() })),
  };
}
