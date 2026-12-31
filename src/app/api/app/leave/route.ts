import type { NextRequest } from 'next/server';
import { json, newId } from '@/lib/server/auth';
import { db, type Query } from '@/lib/server/db';
import { type AppUser, requireAppRole } from '@/lib/server/appAuth';
import { DATE, ID, instituteClosed, todayIso } from '@/lib/server/appOwner';
import { MAX_FILES, fileInfos } from '@/lib/server/appFiles';
import { type Who, adminsOf, familiesOf, notify } from '@/lib/server/appNotify';
import {
  AHEAD_DAYS, BACK_DAYS, type LeaveRow, MAX_LENGTH_DAYS, REASONS, REASON_LABEL, addDays, daysBetween, monthLeave, paidLeavesPerMonth, setSetting, toLeave,
} from '@/lib/server/appLeave';

export const dynamic = 'force-dynamic';

const parse = <T,>(d: unknown) => (typeof d === 'string' ? JSON.parse(d) : d) as T;
const arr = (v: unknown) => (parse<string[]>(v) ?? []).map(String);
/** Requests shown in the lists: from this many days ago. */
const LIST_DAYS = 180;
const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const range = (from: string, to: string) => (from === to ? day(from) : `${day(from)} – ${day(to)}`);

/** Signed-in Admin, teacher or family whose institute is open. */
async function who(req: NextRequest): Promise<{ u: AppUser; error?: undefined } | { error: Response }> {
  const auth = await requireAppRole(req, ['owner', 'teacher', 'family']);
  if (!auth.user) return { error: auth.error as Response };
  const u = auth.user;
  if (u.role === 'owner' && !u.emailVerified) return { error: json({ error: 'Confirm your email first. We sent you a link.', gate: 'verify' }, 403) };
  if (u.role === 'teacher' && !u.links.teacherId) return { error: json({ error: 'This login isn’t linked to a teacher. Please contact your institute.' }, 403) };
  if (u.role === 'family' && !(Array.isArray(u.links.studentIds) && u.links.studentIds[0])) return { error: json({ error: 'This login isn’t linked to a student. Please contact your institute.' }, 403) };
  const closed = await instituteClosed(u.workspaceId, u.role === 'owner' ? { id: u.subjectId, email: u.login, name: u.name } : undefined);
  if (closed) return { error: closed };
  return { u };
}

async function rec<T>(q: Query, ws: string, kind: string, id: string) {
  const { rows } = await q<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = $2 and id = $3`, [ws, kind, id]);
  return rows[0] ? parse<T>(rows[0].data) : null;
}
async function names(q: Query, ws: string, kinds: string[]) {
  const { rows } = await q<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = any($2)`, [ws, kinds]);
  return new Map(rows.map((r) => parse<{ id: string; name: string }>(r.data)).map((x) => [x.id, x.name]));
}
/** "Class 5 · A" for every batch. */
async function batchLabels(q: Query, ws: string) {
  const classes = await names(q, ws, ['classes']);
  const { rows } = await q<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = 'batches'`, [ws]);
  return new Map(rows.map((r) => parse<{ id: string; name: string; classId: string }>(r.data)).map((b) => [b.id, [classes.get(b.classId), b.name].filter(Boolean).join(' · ')]));
}
/** App logins of a teacher record. */
async function teacherAccounts(q: Query, ws: string, teacherId: string): Promise<Who[]> {
  if (!teacherId) return [];
  const { rows } = await q<{ id: string }>(`select id from app_accounts where workspace_id = $1 and role = 'teacher' and active and links->>'teacherId' = $2`, [ws, teacherId]);
  return rows.map((r) => ({ kind: 'account' as const, id: r.id }));
}

async function shape(q: Query, ws: string, rows: LeaveRow[]) {
  const students = await names(q, ws, ['students']);
  const teachers = await names(q, ws, ['teachers']);
  const batches = await batchLabels(q, ws);
  const files = await fileInfos(q, ws, rows.flatMap((r) => arr(r.file_ids)));
  return rows.map((r) =>
    toLeave(r, {
      name: r.kind === 'student' ? students.get(r.student_id) ?? 'Student' : teachers.get(r.teacher_id) ?? 'Teacher',
      batch: batches.get(r.batch_id) ?? '',
      files: arr(r.file_ids).map((id) => files.get(id)).filter(Boolean),
      decidedBy: r.decided_by ? teachers.get(r.decided_by) ?? (r.decided_by === 'admin' ? 'Admin' : '') : '',
    }),
  );
}

/**
 * Leave for the signed-in person:
 *   family  → their child's requests
 *   teacher → their own requests, and requests for the classes they are class teacher of
 *   owner   → every request, paid leaves per month, and each teacher's leave this month and last
 */
export async function GET(req: NextRequest) {
  const a = await who(req);
  if (a.error) return a.error;
  const ws = a.u.workspaceId;
  const { query } = await db();
  const today = todayIso(ws);
  const from = addDays(today, -LIST_DAYS);

  if (a.u.role === 'family') {
    const studentId = String((a.u.links.studentIds as unknown[])[0]);
    const { rows } = await query<LeaveRow>(`select * from app_leave where workspace_id = $1 and kind = 'student' and student_id = $2 and to_date >= $3 order by from_date desc`, [ws, studentId, from]);
    const s = await rec<{ batchId?: string }>(query, ws, 'students', studentId);
    const b = s?.batchId ? await rec<{ teacherId?: string }>(query, ws, 'batches', s.batchId) : null;
    const t = b?.teacherId ? await rec<{ name: string }>(query, ws, 'teachers', b.teacherId) : null;
    return json({ role: 'family', today, classTeacher: t?.name ?? '', leave: await shape(query, ws, rows) });
  }

  if (a.u.role === 'teacher') {
    const teacherId = String(a.u.links.teacherId);
    const { rows: br } = await query<{ id: string }>(`select id from records where workspace_id = $1 and kind = 'batches' and data->>'teacherId' = $2`, [ws, teacherId]);
    const classIds = br.map((r) => r.id);
    const { rows: mine } = await query<LeaveRow>(`select * from app_leave where workspace_id = $1 and kind = 'teacher' and teacher_id = $2 and to_date >= $3 order by from_date desc`, [ws, teacherId, from]);
    const { rows: students } = classIds.length
      ? await query<LeaveRow>(`select * from app_leave where workspace_id = $1 and kind = 'student' and batch_id = any($2) and to_date >= $3 order by from_date desc`, [ws, classIds, from])
      : { rows: [] as LeaveRow[] };
    const month = today.slice(0, 7);
    const allowance = await paidLeavesPerMonth(query, ws);
    return json({ role: 'teacher', today, paidPerMonth: allowance, thisMonth: monthLeave(mine, month, allowance), mine: await shape(query, ws, mine), students: await shape(query, ws, students) });
  }

  // Admin
  const { rows } = await query<LeaveRow>(`select * from app_leave where workspace_id = $1 and to_date >= $2 order by from_date desc`, [ws, from]);
  const allowance = await paidLeavesPerMonth(query, ws);
  const months = [today.slice(0, 7), addDays(`${today.slice(0, 7)}-01`, -1).slice(0, 7)];
  const teacherIds = [...new Set(rows.filter((r) => r.kind === 'teacher').map((r) => r.teacher_id))];
  const summary = teacherIds.flatMap((tid) => months.map((m) => ({ teacherId: tid, month: m, ...monthLeave(rows.filter((r) => r.kind === 'teacher' && r.teacher_id === tid), m, allowance) })));
  const { rows: noClassTeacher } = await query<{ id: string }>(`select id from records where workspace_id = $1 and kind = 'batches' and coalesce(data->>'teacherId', '') = ''`, [ws]);
  return json({ role: 'owner', today, paidPerMonth: allowance, summary, noClassTeacher: noClassTeacher.map((r) => r.id), leave: await shape(query, ws, rows) });
}

/**
 *   family / teacher: { action: 'ask', from, to, reason, detail?, fileIds? }   ·   { action: 'cancel', id }
 *   teacher:          { action: 'decide', id, decision: 'approve' | 'decline', note? }   (student leave of their class)
 *   owner:            { action: 'decide', id, decision, note? }   (teacher leave; student leave only if the class has no class teacher)
 *                     { action: 'paid', id, paid: true | false }   ("paid anyway" for a teacher's leave)
 *                     { action: 'settings', paidPerMonth }
 */
export async function POST(req: NextRequest) {
  const a = await who(req);
  if (a.error) return a.error;
  const u = a.u;
  const ws = u.workspaceId;
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const action = String(b?.action ?? '');
  const { tx } = await db();
  const today = todayIso(ws);
  type Out = { error: string; status: number } | { id: string; tell?: { who: () => Promise<Who[]>; title: string; body: string; dedupe: string } };

  const out: Out = await tx(async (q): Promise<Out> => {
    if (action === 'ask') {
      if (u.role === 'owner') return { error: 'Admins don’t ask for leave here.', status: 403 };
      const from = String(b?.from ?? '');
      const to = String(b?.to ?? '');
      const reason = String(b?.reason ?? '');
      const detail = String(b?.detail ?? '').trim().slice(0, 500);
      const fileIds = Array.isArray(b?.fileIds) ? [...new Set((b.fileIds as unknown[]).map(String))] : [];
      if (!DATE.test(from) || !DATE.test(to)) return { error: 'Choose the dates.', status: 400 };
      if (to < from) return { error: 'The last day must be on or after the first day.', status: 400 };
      if (from < addDays(today, -BACK_DAYS)) return { error: `Leave can be asked for up to ${BACK_DAYS} days back.`, status: 400 };
      if (to > addDays(today, AHEAD_DAYS)) return { error: `Leave can be asked for up to ${AHEAD_DAYS} days ahead.`, status: 400 };
      if (daysBetween(from, to) + 1 > MAX_LENGTH_DAYS) return { error: `One request can be at most ${MAX_LENGTH_DAYS} days.`, status: 400 };
      if (!(REASONS as readonly string[]).includes(reason)) return { error: 'Choose the reason.', status: 400 };
      if (reason === 'other' && !detail) return { error: 'Write the reason.', status: 400 };
      if (fileIds.length > MAX_FILES) return { error: `You can attach up to ${MAX_FILES} files.`, status: 400 };
      if (fileIds.length) {
        const { rows } = await q<{ id: string }>(`select id from app_files where workspace_id = $1 and uploaded_by = $2 and id = any($3)`, [ws, u.subjectId, fileIds]);
        if (rows.length !== fileIds.length) return { error: 'An attachment is missing. Please add it again.', status: 400 };
      }
      const id = newId('lv');
      if (u.role === 'family') {
        const studentId = String((u.links.studentIds as unknown[])[0]);
        const s = await rec<{ id: string; name: string; batchId?: string; centerId?: string; status?: string }>(q, ws, 'students', studentId);
        if (!s || s.status !== 'active') return { error: 'This student is no longer on the institute’s list.', status: 404 };
        const { rows: clash } = await q<{ id: string }>(
          `select id from app_leave where workspace_id = $1 and kind = 'student' and student_id = $2 and status in ('pending', 'approved') and from_date <= $4 and to_date >= $3`,
          [ws, s.id, from, to],
        );
        if (clash.length) return { error: 'There is already a leave request for some of these days.', status: 409 };
        await q(
          `insert into app_leave (id, workspace_id, center_id, kind, student_id, batch_id, from_date, to_date, reason, detail, file_ids, created_by) values ($1, $2, $3, 'student', $4, $5, $6, $7, $8, $9, $10::jsonb, $11)`,
          [id, ws, s.centerId ?? null, s.id, s.batchId ?? '', from, to, reason, detail, JSON.stringify(fileIds), u.subjectId],
        );
        const batch = s.batchId ? await rec<{ teacherId?: string }>(q, ws, 'batches', s.batchId) : null;
        const classTeacher = batch?.teacherId ?? '';
        return {
          id,
          tell: {
            // The class teacher; with no class teacher, the Admin (who then decides).
            who: async () => (classTeacher ? teacherAccounts((await db()).query, ws, classTeacher) : adminsOf(ws)),
            title: `Leave request: ${s.name}`,
            body: `${range(from, to)} · ${REASON_LABEL[reason]}${detail ? ` – ${detail.slice(0, 80).replace(/[.\s]+$/, '')}` : ''}. Tap to approve or decline.`,
            dedupe: `leave-ask:${id}`,
          },
        };
      }
      // Teacher asks the Admin.
      const teacherId = String(u.links.teacherId);
      const t = await rec<{ id: string; name: string; centerId?: string }>(q, ws, 'teachers', teacherId);
      const { rows: clash } = await q<{ id: string }>(
        `select id from app_leave where workspace_id = $1 and kind = 'teacher' and teacher_id = $2 and status in ('pending', 'approved') and from_date <= $4 and to_date >= $3`,
        [ws, teacherId, from, to],
      );
      if (clash.length) return { error: 'You already asked for leave on some of these days.', status: 409 };
      await q(
        `insert into app_leave (id, workspace_id, center_id, kind, teacher_id, from_date, to_date, reason, detail, file_ids, created_by) values ($1, $2, $3, 'teacher', $4, $5, $6, $7, $8, $9::jsonb, $10)`,
        [id, ws, t?.centerId ?? null, teacherId, from, to, reason, detail, JSON.stringify(fileIds), u.subjectId],
      );
      return {
        id,
        tell: { who: () => adminsOf(ws), title: `Leave request: ${t?.name ?? 'Teacher'}`, body: `${range(from, to)} · ${REASON_LABEL[reason]}${detail ? ` – ${detail.slice(0, 80).replace(/[.\s]+$/, '')}` : ''}. Tap to approve or decline.`, dedupe: `leave-ask:${id}` },
      };
    }

    if (action === 'settings') {
      if (u.role !== 'owner') return { error: 'Only the Admin changes this.', status: 403 };
      const n = Math.round(Number(b?.paidPerMonth));
      if (!Number.isFinite(n) || n < 0 || n > 31) return { error: 'Enter paid leaves per month (0 to 31).', status: 400 };
      await setSetting(q, ws, 'leave', { paidPerMonth: n });
      return { id: 'settings' };
    }

    const id = String(b?.id ?? '');
    if (!ID.test(id)) return { error: 'Leave request not found.', status: 404 };
    const { rows } = await q<LeaveRow>(`select * from app_leave where id = $1 and workspace_id = $2`, [id, ws]);
    const r = rows[0];
    if (!r) return { error: 'Leave request not found.', status: 404 };

    if (action === 'cancel') {
      const own = (u.role === 'family' && r.kind === 'student' && r.student_id === String((u.links.studentIds as unknown[])[0])) || (u.role === 'teacher' && r.kind === 'teacher' && r.teacher_id === String(u.links.teacherId));
      if (!own) return { error: 'Only the person who asked can cancel this.', status: 403 };
      if (!(r.status === 'pending' || (r.status === 'approved' && r.from_date > today))) return { error: 'This leave can’t be cancelled now.', status: 409 };
      await q(`update app_leave set status = 'cancelled', updated_at = now() where id = $1`, [id]);
      return { id };
    }

    if (action === 'decide') {
      const decision = String(b?.decision ?? '');
      const note = String(b?.note ?? '').trim().slice(0, 300);
      if (decision !== 'approve' && decision !== 'decline') return { error: 'Choose approve or decline.', status: 400 };
      if (r.status !== 'pending') return { error: r.status === 'cancelled' ? 'This request was cancelled.' : 'This request was already answered.', status: 409 };
      let decidedBy = '';
      if (r.kind === 'student') {
        const batch = r.batch_id ? await rec<{ teacherId?: string }>(q, ws, 'batches', r.batch_id) : null;
        const classTeacher = batch?.teacherId ?? '';
        if (u.role === 'teacher') {
          if (classTeacher !== String(u.links.teacherId)) return { error: 'Only the class teacher answers this request.', status: 403 };
          decidedBy = classTeacher;
        } else if (u.role === 'owner') {
          if (classTeacher) return { error: 'The class teacher answers this request.', status: 403 };
          decidedBy = 'admin';
        } else return { error: 'Not allowed.', status: 403 };
      } else {
        if (u.role !== 'owner') return { error: 'Only the Admin answers a teacher’s leave.', status: 403 };
        decidedBy = 'admin';
      }
      const status = decision === 'approve' ? 'approved' : 'declined';
      await q(`update app_leave set status = $2, decided_by = $3, decided_at = now(), decision_note = $4, updated_at = now() where id = $1`, [id, status, decidedBy, note]);
      const word = decision === 'approve' ? 'approved' : 'declined';
      if (r.kind === 'student') {
        const s = await rec<{ name: string }>(q, ws, 'students', r.student_id);
        return {
          id,
          tell: { who: () => familiesOf(ws, [r.student_id]), title: `Leave ${word}: ${s?.name ?? ''}`.trim(), body: `${range(r.from_date, r.to_date)}${note ? ` · ${note}` : ''}`, dedupe: `leave-done:${id}` },
        };
      }
      return { id, tell: { who: async () => teacherAccounts((await db()).query, ws, r.teacher_id), title: `Your leave is ${word}`, body: `${range(r.from_date, r.to_date)}${note ? ` · ${note}` : ''}`, dedupe: `leave-done:${id}` } };
    }

    if (action === 'paid') {
      if (u.role !== 'owner') return { error: 'Only the Admin changes this.', status: 403 };
      if (r.kind !== 'teacher') return { error: 'Only a teacher’s leave can be paid.', status: 400 };
      await q(`update app_leave set paid = $2, updated_at = now() where id = $1`, [id, b?.paid === true ? true : null]);
      return { id };
    }
    return { error: 'Unknown action.', status: 400 };
  });

  if ('error' in out) return json({ error: out.error }, out.status);
  if (out.tell) {
    const t = out.tell;
    void (async () => notify(ws, await t.who(), { kind: 'leave', title: t.title, body: t.body, url: '/leave', dedupe: t.dedupe }))().catch((e) => console.error('[leave]', (e as Error).message));
  }
  return json({ ok: true, id: out.id });
}
