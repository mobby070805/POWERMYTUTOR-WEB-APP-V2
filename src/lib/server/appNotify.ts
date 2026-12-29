/**
 * App notifications (server only).
 *
 * Every notification is saved in the person's bell list (app_inbox) and, when their phone has
 * registered for pushes (app_push_tokens), also sent to the phone through Expo's push service.
 *
 *   Parents:  absent alert, new homework            (fee reminders stay on WhatsApp)
 *   Teachers: "attendance not marked" 30 min after class starts, new notice from the Admin
 *   Admin:    one evening summary (8 PM), parents signing in for the first time (grouped)
 *
 * The two timed ones run from a small timer that starts the first time the app server is used.
 */
import { newId } from './auth';
import { type Query, db } from './db';
import { loadRegion, localNow, moneyText } from './appRegion';

export type Who = { kind: 'user' | 'account'; id: string };
export interface Note { kind: string; title: string; body: string; url?: string; dedupe?: string }

const parse = <T>(d: unknown) => (typeof d === 'string' ? JSON.parse(d) : d) as T;

/** The institute's time now (its own time zone; India time until it picks another country): { date: 'YYYY-MM-DD', hhmm: 'HH:MM' }. */
export function istNow(ws?: string | null) {
  return localNow(ws);
}

/** Saves the notification for each person (skips repeats with the same dedupe key) and pushes it. */
export async function notify(ws: string, who: Who[], n: Note) {
  if (!who.length) return 0;
  const { query } = await db();
  const fresh: Who[] = [];
  for (const w of who) {
    const { rows } = await query<{ id: string }>(
      `insert into app_inbox (id, workspace_id, subject_kind, subject_id, kind, title, body, url, dedupe) values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       on conflict (dedupe) do nothing returning id`,
      [newId('inb'), ws, w.kind, w.id, n.kind, n.title.slice(0, 140), n.body.slice(0, 400), n.url ?? '', n.dedupe ? `${n.dedupe}|${w.kind}:${w.id}` : null],
    );
    if (rows[0]) fresh.push(w);
  }
  if (fresh.length) void push(query, fresh, n).catch((e) => console.error('[push]', (e as Error).message));
  return fresh.length;
}

/** Sends to every registered phone of these people via the Expo push service (100 per request). */
async function push(query: Query, who: Who[], n: Note) {
  const { rows } = await query<{ token: string }>(
    `select distinct token from app_push_tokens where (subject_kind || ':' || subject_id) = any($1)`,
    [who.map((w) => `${w.kind}:${w.id}`)],
  );
  const tokens = rows.map((r) => r.token).filter((t) => /^Expo(nent)?PushToken\[.+\]$/.test(t));
  for (let i = 0; i < tokens.length; i += 100) {
    const chunk = tokens.slice(i, i + 100);
    const res = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      body: JSON.stringify(chunk.map((to) => ({ to, title: n.title, body: n.body, data: { url: n.url ?? '' }, sound: 'default', channelId: 'default', priority: 'high' }))),
    });
    const out = (await res.json().catch(() => null)) as { data?: { status: string; details?: { error?: string } }[] } | null;
    // A phone that uninstalled the app: stop sending to it.
    const dead = (out?.data ?? []).map((t, k) => (t.details?.error === 'DeviceNotRegistered' ? chunk[k] : null)).filter(Boolean);
    if (dead.length) await query(`delete from app_push_tokens where token = any($1)`, [dead]);
  }
}

// ── Who to tell ──────────────────────────────────────────────────────────────────────────

/** Family logins (one per child) for these students. */
export async function familiesOf(ws: string, studentIds: string[]): Promise<Who[]> {
  if (!studentIds.length) return [];
  const { rows } = await (await db()).query<{ id: string; links: unknown }>(`select id, links from app_accounts where workspace_id = $1 and role = 'family' and active`, [ws]);
  const want = new Set(studentIds);
  return rows.filter((r) => (parse<{ studentIds?: string[] }>(r.links).studentIds ?? []).some((s) => want.has(s))).map((r) => ({ kind: 'account' as const, id: r.id }));
}

/** Teacher logins, optionally only teachers of one branch. */
export async function teachersOf(ws: string, centerId?: string | null): Promise<Who[]> {
  const { query } = await db();
  const { rows } = await query<{ id: string; links: unknown }>(`select id, links from app_accounts where workspace_id = $1 and role = 'teacher' and active`, [ws]);
  let list = rows.map((r) => ({ id: r.id, teacherId: parse<{ teacherId?: string }>(r.links).teacherId ?? '' }));
  if (centerId) {
    const { rows: t } = await query<{ id: string }>(`select id from records where workspace_id = $1 and kind = 'teachers' and data->>'centerId' = $2`, [ws, centerId]);
    const inBranch = new Set(t.map((x) => x.id));
    list = list.filter((x) => inBranch.has(x.teacherId));
  }
  return list.map((x) => ({ kind: 'account' as const, id: x.id }));
}

/** The institute's website accounts (the Admin). */
export async function adminsOf(ws: string): Promise<Who[]> {
  const { rows } = await (await db()).query<{ id: string }>(`select id from users where workspace_id = $1`, [ws]);
  return rows.map((r) => ({ kind: 'user' as const, id: r.id }));
}

/** A parent signed in for the first time: one grouped, unread note per Admin per day ("3 parents started using the app"). */
export async function firstSignIn(ws: string, studentName: string) {
  const { query } = await db();
  const { date } = istNow(ws);
  for (const a of await adminsOf(ws)) {
    const key = `firstlogin:${date}|user:${a.id}`;
    const { rows } = await query<{ id: string; meta: unknown; read_at: string | null }>(`select id, meta, read_at from app_inbox where dedupe = $1`, [key]);
    const names = [...(parse<{ names?: string[] }>(rows[0]?.meta ?? {}).names ?? []), studentName];
    const title = names.length === 1 ? `${studentName}’s family started using the app` : `${names.length} families started using the app today`;
    const body = names.length === 1 ? 'They signed in for the first time.' : `${names.slice(-3).join(', ')}${names.length > 3 ? ` and ${names.length - 3} more` : ''}.`;
    if (rows[0]) {
      // Update the same note instead of sending another one.
      await query(`update app_inbox set title = $2, body = $3, meta = $4::jsonb, read_at = null, created_at = now() where id = $1`, [rows[0].id, title, body, JSON.stringify({ names })]);
    } else {
      await query(
        `insert into app_inbox (id, workspace_id, subject_kind, subject_id, kind, title, body, url, dedupe, meta) values ($1, $2, 'user', $3, 'firstlogin', $4, $5, '/logins', $6, $7::jsonb) on conflict (dedupe) do nothing`,
        [newId('inb'), ws, a.id, title, body, key, JSON.stringify({ names })],
      );
      void push(query, [a], { kind: 'firstlogin', title, body, url: '/logins' }).catch(() => undefined);
    }
  }
}

// ── Timed: attendance reminders and the evening summary ─────────────────────────────────

type Batch = { id: string; centerId: string; classId: string; name: string; teacherId: string; weekdays: number[]; startTime: string; endTime: string; startDate?: string; endDate?: string };
const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
export const time12 = (hhmm: string) => {
  const h = Number(hhmm.slice(0, 2));
  return `${((h + 11) % 12) + 1}:${hhmm.slice(3, 5)} ${h < 12 ? 'AM' : 'PM'}`;
};
const runsOn = (b: Batch, date: string) => b.weekdays?.includes(new Date(`${date}T00:00:00Z`).getUTCDay()) && (!b.startDate || b.startDate <= date) && (!b.endDate || b.endDate >= date);

async function records<T>(q: Query, ws: string, kind: string) {
  const { rows } = await q<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = $2`, [ws, kind]);
  return rows.map((r) => parse<T>(r.data));
}

export const REMIND_AFTER_MIN = 30;
export const SUMMARY_AT = '20:00';

/** One pass: remind teachers about unmarked classes, and send the Admin's evening summary once. */
export async function notifierTick(at?: { date: string; hhmm: string }) {
  const { query } = await db();
  // Only institutes that use the app (someone has signed in to it).
  const { rows: wss } = await query<{ workspace_id: string }>(`select distinct workspace_id from app_sessions`);
  for (const { workspace_id: ws } of wss) {
    // Each institute's own time (its country's time zone; India time until it picks another).
    await loadRegion(ws, query);
    const { date, hhmm } = at ?? istNow(ws);
    const now = minutes(hhmm);
    const [batches, students, sessions] = await Promise.all([
      records<Batch>(query, ws, 'batches'),
      records<{ id: string; batchId: string; status: string; joinedOn?: string }>(query, ws, 'students'),
      query<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = 'attendance' and data->>'date' = $2`, [ws, date]).then((r) => r.rows.map((x) => parse<{ batchId: string; absentIds: string[] }>(x.data))),
    ]);
    const classes = await records<{ id: string; name: string }>(query, ws, 'classes');
    const className = new Map(classes.map((c) => [c.id, c.name]));
    const roster = (batchId: string) => students.filter((s) => s.batchId === batchId && s.status === 'active' && (!s.joinedOn || s.joinedOn <= date));
    const today = batches.filter((b) => runsOn(b, date) && roster(b.id).length);
    const marked = new Map(sessions.map((s) => [s.batchId, s]));

    // Teachers: 30 minutes after the class starts, still not marked (only while the class is on or just ended).
    const { rows: tacc } = await query<{ id: string; links: unknown }>(`select id, links from app_accounts where workspace_id = $1 and role = 'teacher' and active`, [ws]);
    const accOf = new Map(tacc.map((a) => [parse<{ teacherId?: string }>(a.links).teacherId ?? '', a.id]));
    for (const b of today) {
      const acc = accOf.get(b.teacherId);
      if (!acc || marked.has(b.id)) continue;
      if (now < minutes(b.startTime) + REMIND_AFTER_MIN || now > Math.max(minutes(b.endTime), minutes(b.startTime) + REMIND_AFTER_MIN) + 120) continue;
      const label = [className.get(b.classId), b.name].filter(Boolean).join(' · ');
      await notify(ws, [{ kind: 'account', id: acc }], {
        kind: 'attendance-reminder',
        title: 'Attendance not marked yet',
        body: `${label} (${time12(b.startTime)}). Tap to mark it now.`,
        url: `/take/${b.id}`,
        dedupe: `attrem:${b.id}:${date}`,
      });
    }

    // Families: online classes starting within 15 minutes (once per class and time).
    {
      const { onlineReminders } = await import('./appOnline');
      await onlineReminders(ws, { date, hhmm }).catch((e) => console.error('[notifier] online', (e as Error).message));
    }

    // Fees: add the late fee to bills that are unpaid past the grace days (when the Admin switched it on).
    {
      const { applyLateFees } = await import('./appLateFee');
      await applyLateFees(ws, date).catch((e) => console.error('[notifier] late fee', (e as Error).message));
      const { applyTax } = await import('./appTax');
      await applyTax(ws, date).catch((e) => console.error('[notifier] tax', (e as Error).message));
    }

    // Admin: one summary each evening.
    if (hhmm >= SUMMARY_AT) {
      const notMarked = today.filter((b) => !marked.has(b.id) && minutes(b.startTime) <= now).length;
      const absent = sessions.reduce((n, s) => n + (s.absentIds?.length ?? 0), 0);
      const invoices = await records<{ status: string; paidOn?: string; total: number }>(query, ws, 'invoices');
      const collected = invoices.filter((i) => i.status === 'paid' && i.paidOn === date).reduce((n, i) => n + Number(i.total || 0), 0);
      const parts = [
        today.length ? (notMarked ? `${notMarked} of ${today.length} classes not marked` : `All ${today.length} classes marked`) : 'No classes today',
        `${absent} absent`,
        `${moneyText(ws, collected)} collected`,
      ];
      await notify(ws, await adminsOf(ws), { kind: 'summary', title: 'Today at your institute', body: `${parts.join(' · ')}.`, url: '/owner', dedupe: `summary:${date}` });
    }
  }
}

/** Starts the 5-minute timer once per server process. */
export function ensureNotifier() {
  const g = globalThis as unknown as { __pmtAppNotifier?: ReturnType<typeof setInterval> };
  if (g.__pmtAppNotifier) return;
  const run = () => void notifierTick().catch((e) => console.error('[notifier]', (e as Error).message));
  g.__pmtAppNotifier = setInterval(run, 5 * 60_000);
  setTimeout(run, 10_000);
}
