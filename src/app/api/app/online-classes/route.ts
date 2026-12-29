import type { NextRequest } from 'next/server';
import { json, newId } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { type AppUser, requireAppRole } from '@/lib/server/appAuth';
import { DATE, ID, instituteClosed } from '@/lib/server/appOwner';
import { istNow } from '@/lib/server/appNotify';
import {
  MAX_DAYS_AHEAD, type OnlineRow, TIME, inReminderWindow, minutesOf, parseMeetingLink, recordNames, remindOnline, targetLabels, teacherTargets, tellCancelled, toClass,
} from '@/lib/server/appOnline';

export const dynamic = 'force-dynamic';

const parse = <T,>(d: unknown) => (typeof d === 'string' ? JSON.parse(d) : d) as T;
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);
/** Past classes shown in the lists. */
const PAST_DAYS = 30;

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

/**
 * Online classes for the signed-in person:
 *   teacher → the ones for their batches / teams (and what they can schedule for)
 *   family  → their child's batch and teams
 *   owner   → every one (watch only, no links)
 * From 30 days ago onwards.
 */
export async function GET(req: NextRequest) {
  const a = await who(req);
  if (a.error) return a.error;
  const ws = a.u.workspaceId;
  const { query } = await db();
  const now = istNow(ws);
  const from = addDays(now.date, -PAST_DAYS);
  const subjects = await recordNames(query, ws, ['subjects']);
  const teachers = await recordNames(query, ws, ['teachers']);
  const labels = await targetLabels(query, ws);
  const shape = (r: OnlineRow) => toClass(r, { label: labels.get(r.target_id)?.label ?? '', subject: subjects.get(r.subject_id) ?? '', teacher: teachers.get(r.teacher_id) ?? '' });
  const sort = (list: ReturnType<typeof shape>[]) => list.sort((x, y) => x.date.localeCompare(y.date) || x.start.localeCompare(y.start));

  if (a.u.role === 'teacher') {
    const teacherId = String(a.u.links.teacherId);
    const targets = await teacherTargets(query, ws, teacherId);
    const ids = targets.map((t) => t.id);
    const { rows } = ids.length
      ? await query<OnlineRow>(`select * from app_online_classes where workspace_id = $1 and on_date >= $2 and (target_id = any($3) or teacher_id = $4)`, [ws, from, ids, teacherId])
      : await query<OnlineRow>(`select * from app_online_classes where workspace_id = $1 and on_date >= $2 and teacher_id = $3`, [ws, from, teacherId]);
    return json({
      role: 'teacher', today: now.date, now: now.hhmm, maxDaysAhead: MAX_DAYS_AHEAD,
      targets: targets.map((t) => ({ ...t, subjects: t.subjectIds.map((id) => ({ id, name: subjects.get(id) ?? 'Subject' })) })),
      classes: sort(rows.map((r) => ({ ...shape(r), mine: r.teacher_id === teacherId }))),
    });
  }

  if (a.u.role === 'family') {
    const studentId = String((a.u.links.studentIds as unknown[])[0]);
    const { rows: st } = await query<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = 'students' and id = $2`, [ws, studentId]);
    const s = st[0] ? parse<{ batchId?: string; status?: string }>(st[0].data) : null;
    const { rows: tm } = await query<{ team_id: string }>(`select team_id from app_team_members where workspace_id = $1 and student_id = $2`, [ws, studentId]);
    const ids = [...(s?.batchId && s.status === 'active' ? [s.batchId] : []), ...tm.map((r) => r.team_id)];
    const { rows } = ids.length
      ? await query<OnlineRow>(`select * from app_online_classes where workspace_id = $1 and on_date >= $2 and target_id = any($3)`, [ws, from, ids])
      : { rows: [] as OnlineRow[] };
    return json({ role: 'family', today: now.date, now: now.hhmm, classes: sort(rows.map(shape)) });
  }

  // Admin: watch only. The link isn't needed (and isn't sent).
  const { rows } = await query<OnlineRow>(`select * from app_online_classes where workspace_id = $1 and on_date >= $2`, [ws, from]);
  return json({ role: 'owner', today: now.date, now: now.hhmm, classes: sort(rows.map((r) => ({ ...shape(r), link: '' }))) });
}

/**
 * Teacher only:
 *   { action: 'create', targetId, subjectId?, date, start, end, link, note }
 *   { action: 'update', id, date, start, end, link, note }
 *   { action: 'cancel', id }
 */
export async function POST(req: NextRequest) {
  const a = await who(req);
  if (a.error) return a.error;
  if (a.u.role !== 'teacher') return json({ error: 'Only teachers create online classes.' }, 403);
  const ws = a.u.workspaceId;
  const teacherId = String(a.u.links.teacherId);
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const action = String(b?.action ?? '');
  const { tx, query } = await db();
  const now = istNow(ws);

  const out = await tx(async (q) => {
    const targets = await teacherTargets(q, ws, teacherId);

    /** Date, times, link and note from the request, checked. */
    const fields = () => {
      const date = String(b?.date ?? '');
      const start = String(b?.start ?? '');
      const end = String(b?.end ?? '');
      const note = String(b?.note ?? '').trim().slice(0, 300);
      if (!DATE.test(date)) return { error: 'Choose the date.' };
      if (date < now.date) return { error: 'The date can’t be in the past.' };
      if (date > addDays(now.date, MAX_DAYS_AHEAD)) return { error: `You can plan online classes up to ${MAX_DAYS_AHEAD} days ahead.` };
      if (!TIME.test(start) || !TIME.test(end)) return { error: 'Choose the start and end time.' };
      if (minutesOf(end) <= minutesOf(start)) return { error: 'The end time must be after the start time.' };
      if (date === now.date && minutesOf(end) <= minutesOf(now.hhmm)) return { error: 'That time has already passed today.' };
      const link = parseMeetingLink(String(b?.link ?? ''));
      if (!link) return { error: 'Please paste a Google Meet or Zoom meeting link.' };
      return { date, start, end, note, ...link };
    };
    const overlaps = async (targetId: string, date: string, start: string, end: string, notId = '') => {
      const { rows } = await q<{ start_time: string; end_time: string }>(
        `select start_time, end_time from app_online_classes where workspace_id = $1 and target_id = $2 and on_date = $3 and status = 'scheduled' and id <> $4`,
        [ws, targetId, date, notId],
      );
      return rows.some((r) => minutesOf(start) < minutesOf(r.end_time) && minutesOf(end) > minutesOf(r.start_time));
    };

    if (action === 'create') {
      const t = targets.find((x) => x.id === String(b?.targetId ?? ''));
      if (!t) return { error: 'Choose one of your classes.', status: 403 };
      const f = fields();
      if ('error' in f) return { error: f.error, status: 400 };
      // Subject (schools): a subject teacher's own subject (their only one when not given); a class teacher may pick theirs or none.
      let subjectId = String(b?.subjectId ?? '');
      if (!t.classTeacher) {
        if (!subjectId && t.subjectIds.length === 1) subjectId = t.subjectIds[0];
        if (!t.subjectIds.includes(subjectId)) return { error: 'Choose the subject you teach in this class.', status: 400 };
      } else if (subjectId && !t.subjectIds.includes(subjectId)) subjectId = '';
      if (await overlaps(t.id, f.date, f.start, f.end)) return { error: 'This class already has an online class at that time.', status: 409 };
      const id = newId('olc');
      await q(
        `insert into app_online_classes (id, workspace_id, center_id, target_kind, target_id, subject_id, teacher_id, on_date, start_time, end_time, link, provider, note)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
        [id, ws, t.centerId, t.kind, t.id, subjectId, teacherId, f.date, f.start, f.end, f.link, f.provider, f.note],
      );
      return { id };
    }

    const id = String(b?.id ?? '');
    if (!ID.test(id)) return { error: 'Online class not found.', status: 404 };
    const { rows } = await q<OnlineRow>(`select * from app_online_classes where id = $1 and workspace_id = $2`, [id, ws]);
    const r = rows[0];
    if (!r) return { error: 'Online class not found.', status: 404 };
    if (r.teacher_id !== teacherId) return { error: 'Only the teacher who created this online class can change it.', status: 403 };
    if (r.status === 'cancelled') return { error: 'This online class was cancelled.', status: 409 };
    if (r.on_date < now.date || (r.on_date === now.date && minutesOf(r.end_time) <= minutesOf(now.hhmm))) return { error: 'This online class is over.', status: 409 };

    if (action === 'update') {
      const f = fields();
      if ('error' in f) return { error: f.error, status: 400 };
      if (await overlaps(r.target_id, f.date, f.start, f.end, r.id)) return { error: 'This class already has an online class at that time.', status: 409 };
      await q(
        `update app_online_classes set on_date = $2, start_time = $3, end_time = $4, link = $5, provider = $6, note = $7, updated_at = now() where id = $1`,
        [id, f.date, f.start, f.end, f.link, f.provider, f.note],
      );
      return { id };
    }
    if (action === 'cancel') {
      await q(`update app_online_classes set status = 'cancelled', cancelled_at = now(), updated_at = now() where id = $1`, [id]);
      return { id, cancelled: r };
    }
    return { error: 'Unknown action.', status: 400 };
  });
  if ('error' in out) return json({ error: out.error }, out.status ?? 400);

  // Tell families: cancelled, or starting within 15 minutes (the 5-minute timer covers the rest).
  void (async () => {
    const labels = await targetLabels(query, ws);
    const subjects = await recordNames(query, ws, ['subjects']);
    if ('cancelled' in out && out.cancelled) {
      const r = out.cancelled;
      await tellCancelled(ws, r, labels.get(r.target_id)?.label ?? '', subjects.get(r.subject_id) ?? '');
      return;
    }
    const { rows } = await query<OnlineRow>(`select * from app_online_classes where id = $1`, [out.id]);
    const r = rows[0];
    if (r && r.status === 'scheduled' && inReminderWindow(r, now)) await remindOnline(ws, r, labels.get(r.target_id)?.label ?? '', subjects.get(r.subject_id) ?? '');
  })().catch((e) => console.error('[online]', (e as Error).message));
  return json({ ok: true, id: out.id });
}
