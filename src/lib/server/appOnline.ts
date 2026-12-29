/**
 * Online classes (server only).
 *
 * A teacher creates an online class only when they choose to, for a particular day: one of their own
 * batches (class teacher or subject teacher) or a sports team they coach, a time, and a Google Meet or
 * Zoom link. Families of that batch / team see a Join button from 15 minutes before until it ends, and
 * get one reminder about 15 minutes before. The Admin only watches (no create, edit or cancel).
 * Nothing is deleted: a cancelled class keeps its row with status 'cancelled'.
 */
import { type Query, db } from './db';
import { teachingBatches } from './appTeacher';
import { familiesOf, istNow, notify, time12 } from './appNotify';
import { ACTIVITIES, isActivity } from './appActivities';

const parse = <T>(d: unknown) => (typeof d === 'string' ? JSON.parse(d) : d) as T;

export const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
/** The Join button shows this many minutes before the start, and the reminder goes out in this window. */
export const JOIN_BEFORE_MIN = 15;
/** How far ahead an online class can be scheduled. */
export const MAX_DAYS_AHEAD = 60;

export const minutesOf = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/**
 * Finds the Meet or Zoom link in what the teacher pasted (it may be the whole invite text) and checks it.
 * Returns null when there is no Google Meet or Zoom meeting link.
 */
export function parseMeetingLink(raw: string): { link: string; provider: 'meet' | 'zoom' } | null {
  const text = String(raw ?? '').trim();
  const found = text.match(/(?:https?:\/\/)?(?:[a-z0-9-]+\.)*(?:meet\.google\.com|zoom\.us|zoom\.com)\/[^\s<>"')]+/i);
  if (!found) return null;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(found[0]) ? found[0] : `https://${found[0]}`);
  } catch {
    return null;
  }
  url.protocol = 'https:';
  const host = url.hostname.toLowerCase();
  const path = url.pathname;
  if (host === 'meet.google.com') {
    // meet.google.com/abc-defg-hij (or a named lookup link); not the bare home page.
    if (!/^\/(lookup\/)?[a-z0-9-]{3,}$/i.test(path.replace(/\/$/, ''))) return null;
    return { link: url.toString().slice(0, 500), provider: 'meet' };
  }
  if (host === 'zoom.us' || host.endsWith('.zoom.us') || host === 'zoom.com' || host.endsWith('.zoom.com')) {
    // Meeting links: /j/123…, /w/123…, /my/name, /wc/join/123…, /s/123…
    if (!/^\/(j|w|s|my|wc(\/join)?)\/[\w.-]+/i.test(path)) return null;
    return { link: url.toString().slice(0, 500), provider: 'zoom' };
  }
  return null;
}

export interface OnlineRow {
  id: string; center_id: string | null; target_kind: string; target_id: string; subject_id: string; teacher_id: string;
  on_date: string; start_time: string; end_time: string; link: string; provider: string; note: string; status: string; created_at: string;
}

/** A class the teacher can schedule for: their batches and the teams they coach. */
export interface Target { kind: 'batch' | 'team'; id: string; centerId: string | null; label: string; classTeacher: boolean; subjectIds: string[]; startTime: string; endTime: string; weekdays: number[] }

async function names(q: Query, ws: string, kinds: string[]) {
  const { rows } = await q<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = any($2)`, [ws, kinds]);
  return new Map(rows.map((r) => parse<{ id: string; name: string }>(r.data)).map((x) => [x.id, x.name]));
}

const teamLabel = (sport: string, name: string) => `${isActivity(sport) ? ACTIVITIES[sport].label : sport} · ${name}`;

/** Everything the teacher may schedule an online class for. */
export async function teacherTargets(q: Query, ws: string, teacherId: string): Promise<Target[]> {
  const { batches, roles } = await teachingBatches(q, ws, teacherId);
  const classNames = await names(q, ws, ['classes']);
  const today = istNow(ws).date;
  const out: Target[] = batches
    .filter((b) => !b.endDate || b.endDate >= today)
    .map((b) => ({
      kind: 'batch' as const, id: b.id, centerId: b.centerId ?? null, label: [classNames.get(b.classId), b.name].filter(Boolean).join(' · '),
      classTeacher: roles[b.id]?.classTeacher ?? true, subjectIds: roles[b.id]?.subjectIds ?? [], startTime: b.startTime ?? '', endTime: b.endTime ?? '', weekdays: b.weekdays ?? [],
    }));
  const { rows: teams } = await q<{ id: string; center_id: string | null; sport: string; name: string; weekdays: unknown; start_time: string; end_time: string }>(
    `select id, center_id, sport, name, weekdays, start_time, end_time from app_teams where workspace_id = $1 and coach_id = $2 and active`,
    [ws, teacherId],
  );
  for (const t of teams) {
    out.push({ kind: 'team', id: t.id, centerId: t.center_id, label: teamLabel(t.sport, t.name), classTeacher: true, subjectIds: [], startTime: t.start_time ?? '', endTime: t.end_time ?? '', weekdays: parse<number[]>(t.weekdays) ?? [] });
  }
  return out.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
}

/** Labels for any batch / team ids (Admin list, family list). */
export async function targetLabels(q: Query, ws: string): Promise<Map<string, { label: string; centerId: string | null }>> {
  const classNames = await names(q, ws, ['classes']);
  const { rows } = await q<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = 'batches'`, [ws]);
  const out = new Map<string, { label: string; centerId: string | null }>();
  for (const r of rows) {
    const b = parse<{ id: string; name: string; classId: string; centerId: string }>(r.data);
    out.set(b.id, { label: [classNames.get(b.classId), b.name].filter(Boolean).join(' · '), centerId: b.centerId ?? null });
  }
  const { rows: teams } = await q<{ id: string; center_id: string | null; sport: string; name: string }>(`select id, center_id, sport, name from app_teams where workspace_id = $1`, [ws]);
  for (const t of teams) out.set(t.id, { label: teamLabel(t.sport, t.name), centerId: t.center_id });
  return out;
}

/** Active students of a batch or members of a team. */
export async function studentsOfTarget(q: Query, ws: string, kind: string, id: string) {
  if (kind === 'team') {
    const { rows } = await q<{ student_id: string }>(`select student_id from app_team_members where workspace_id = $1 and team_id = $2`, [ws, id]);
    return rows.map((r) => r.student_id);
  }
  const { rows } = await q<{ id: string }>(`select id from records where workspace_id = $1 and kind = 'students' and data->>'batchId' = $2 and data->>'status' = 'active'`, [ws, id]);
  return rows.map((r) => r.id);
}

export function toClass(r: OnlineRow, extra: { label?: string; subject?: string; teacher?: string } = {}) {
  return {
    id: r.id, targetKind: r.target_kind, targetId: r.target_id, label: extra.label ?? '', centerId: r.center_id,
    subjectId: r.subject_id || '', subject: extra.subject ?? '', teacherId: r.teacher_id, teacher: extra.teacher ?? '',
    date: r.on_date, start: r.start_time, end: r.end_time, link: r.link, provider: r.provider, note: r.note, status: r.status,
  };
}

const dayText = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

/** "Maths – Class 5 · A online class starts at 5:00 PM. Tap to join." to every family of the batch / team (once per class and time). */
export async function remindOnline(ws: string, r: OnlineRow, label: string, subject: string) {
  const { query } = await db();
  const who = await familiesOf(ws, await studentsOfTarget(query, ws, r.target_kind, r.target_id));
  const name = [subject, label].filter(Boolean).join(' – ');
  return notify(ws, who, {
    kind: 'online-class',
    title: `Online class at ${time12(r.start_time)}`,
    body: `${name} online class starts at ${time12(r.start_time)}. Tap to join.`,
    url: '/online-classes',
    dedupe: `online:${r.id}:${r.on_date}:${r.start_time}`,
  });
}

/** Families are told when an online class they may be waiting for is cancelled. */
export async function tellCancelled(ws: string, r: OnlineRow, label: string, subject: string) {
  const { query } = await db();
  const who = await familiesOf(ws, await studentsOfTarget(query, ws, r.target_kind, r.target_id));
  const name = [subject, label].filter(Boolean).join(' – ');
  return notify(ws, who, {
    kind: 'online-class',
    title: 'Online class cancelled',
    body: `${name} online class on ${dayText(r.on_date)} at ${time12(r.start_time)} is cancelled.`,
    url: '/online-classes',
    dedupe: `online-cancel:${r.id}`,
  });
}

/** Is it time to remind (from 15 minutes before the start until the start)? */
export const inReminderWindow = (r: Pick<OnlineRow, 'on_date' | 'start_time' | 'end_time'>, now: { date: string; hhmm: string }) => {
  if (r.on_date !== now.date) return false;
  const left = minutesOf(r.start_time) - minutesOf(now.hhmm);
  return left <= JOIN_BEFORE_MIN && minutesOf(now.hhmm) < minutesOf(r.end_time);
};

/** Timed (every 5 minutes, with the other app reminders): online classes starting within 15 minutes. */
export async function onlineReminders(ws: string, now: { date: string; hhmm: string }) {
  const { query } = await db();
  const { rows } = await query<OnlineRow>(`select * from app_online_classes where workspace_id = $1 and on_date = $2 and status = 'scheduled'`, [ws, now.date]);
  const due = rows.filter((r) => inReminderWindow(r, now) && minutesOf(now.hhmm) <= minutesOf(r.start_time));
  if (!due.length) return;
  const labels = await targetLabels(query, ws);
  const subjects = await names(query, ws, ['subjects']);
  for (const r of due) await remindOnline(ws, r, labels.get(r.target_id)?.label ?? '', subjects.get(r.subject_id) ?? '');
}

export { names as recordNames };
