/**
 * Institute Owner data for the mobile app (server only).
 *
 * The owner works on the SAME records as the website (students, batches, attendance, invoices…),
 * written exactly the way the website writes them, and only ever inside the owner's own workspace
 * (taken from the sign-in, never from the request). App-only things (teacher / parent logins,
 * institute codes) live in the app_* tables.
 */
import type { NextRequest } from 'next/server';
import { randomInt } from 'node:crypto';
import { billingFor, gateFor } from './access';
import { json } from './auth';
import { type Query, db } from './db';
import { type AppUser, requireAppRole } from './appAuth';
import { localToday } from './appRegion';

/** Signed-in owner whose institute may use the app right now, or the response to send. */
export async function requireOwner(req: NextRequest): Promise<{ user: AppUser; error?: undefined } | { error: Response }> {
  const auth = await requireAppRole(req, ['owner']);
  if (!auth.user) return { error: auth.error as Response };
  // Same rule as the website: nothing opens until the owner has confirmed their email.
  if (!auth.user.emailVerified) return { error: json({ error: 'Confirm your email first. We sent you a link.', gate: 'verify' }, 403) };
  const closed = await instituteClosed(auth.user.workspaceId, { id: auth.user.subjectId, email: auth.user.login, name: auth.user.name });
  if (closed) return { error: closed };
  return { user: auth.user };
}

/**
 * Null when the institute may use the app now, else the response to send: paused by Power My Tutor,
 * or no active plan (same rules as the website; an app trial or free access also opens it).
 * `owner` defaults to the institute's first website account (used for teacher and family sign-ins).
 */
export async function instituteClosed(workspaceId: string, owner?: { id: string; email: string; name: string }): Promise<Response | null> {
  const { query } = await db();
  const { rows } = await query<{ blocked: boolean; free_access: boolean; trial: boolean }>(
    `select blocked, free_access, (trial_ends_at is not null and trial_ends_at > now()) as trial from app_workspace_controls where workspace_id = $1`,
    [workspaceId],
  );
  const c = rows[0];
  if (c?.blocked) return json({ error: 'This institute’s account is paused. Please contact Power My Tutor support.', gate: 'blocked' }, 403);
  if (c?.free_access || c?.trial) return null;
  let o = owner;
  if (!o) {
    const { rows: us } = await query<{ id: string; email: string; name: string }>(`select id, email, name from users where workspace_id = $1 order by created_at limit 1`, [workspaceId]);
    o = us[0];
    if (!o) return json({ error: 'This institute isn’t set up yet.', gate: 'billing' }, 403);
  }
  const su = { ...o, role: 'owner', workspaceId, emailVerified: true };
  const billing = await billingFor(su);
  if (gateFor(su, billing) === 'billing') {
    const ended = billing.trial.ended;
    const msg = owner
      ? billing.trial.available
        ? 'Choose a plan to start your 5-day free trial.'
        : ended
          ? 'Your free trial has ended. Choose a plan to continue. Your data is safe.'
          : 'Your plan isn’t active. Choose a plan to continue.'
      : ended
        ? 'Your institute’s free trial has ended. Please tell your institute.'
        : 'Your institute’s plan isn’t active. Please tell your institute.';
    return json({ error: msg, gate: 'billing', trial: billing.trial.available ? 'available' : ended ? 'ended' : 'none' }, 403);
  }
  return null;
}

/** Writes one record the same way the website's save does, and marks the workspace as changed. */
export async function upsertRecord(q: Query, workspaceId: string, kind: string, id: string, centerId: string | null, data: unknown) {
  await q(
    `insert into records (workspace_id, kind, id, center_id, data, updated_at) values ($1, $2, $3, $4, $5::jsonb, now())
     on conflict (workspace_id, kind, id) do update set data = excluded.data, center_id = excluded.center_id, updated_at = now()`,
    [workspaceId, kind, id, centerId, JSON.stringify(data)],
  );
  await q(`update workspaces set updated_at = now(), last_active_at = now() where id = $1`, [workspaceId]);
}

export async function getRecord<T>(q: Query, workspaceId: string, kind: string, id: string) {
  const { rows } = await q<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = $2 and id = $3`, [workspaceId, kind, id]);
  if (!rows[0]) return null;
  return (typeof rows[0].data === 'string' ? JSON.parse(rows[0].data) : rows[0].data) as T;
}

/** The short code teachers and parents type. Made once per institute, e.g. "SUNRI4821". */
export async function ensureInstituteCode(workspaceId: string, name: string) {
  const { query } = await db();
  const { rows } = await query<{ code: string }>(`select code from app_institute_codes where workspace_id = $1`, [workspaceId]);
  if (rows[0]) return rows[0].code;
  // New academies: 4 letters of the name + 6 random letters/digits (no look-alikes like O/0, I/1),
  // e.g. "STAR7KQ4MZ": about 700 million possibilities, so a code can't be guessed from the name.
  // Codes already given out stay exactly as they are.
  const letters = (name.toUpperCase().replace(/[^A-Z]/g, '') || 'PMT').slice(0, 4).padEnd(3, 'X');
  const POOL = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let i = 0; i < 20; i++) {
    let tail = '';
    for (let k = 0; k < 6; k++) tail += POOL[randomInt(POOL.length)];
    const code = `${letters}${tail}`;
    const { rows: ins } = await query<{ code: string }>(
      `insert into app_institute_codes (workspace_id, code) values ($1, $2) on conflict do nothing returning code`,
      [workspaceId, code],
    );
    if (ins[0]) return ins[0].code;
    const { rows: again } = await query<{ code: string }>(`select code from app_institute_codes where workspace_id = $1`, [workspaceId]);
    if (again[0]) return again[0].code;
  }
  throw new Error('Could not create an institute code.');
}

/** The institute's "today" in its own time zone (India time until it picks another country). */
export const todayIso = (ws?: string | null) => localToday(ws);

export const ID = /^[\w:.\-]{1,160}$/;
export const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A real calendar day 'YYYY-MM-DD' (not 2026-02-30). */
export const realDay = (s: string) => {
  const t = DATE.test(s) ? Date.parse(`${s}T00:00:00Z`) : NaN;
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === s;
};
/** A real month 'YYYY-MM' (01–12). */
export const realMonth = (s: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(s);

/** Easy to read out and type: 4 letters + 4 digits, no look-alike characters (e.g. "Kmtq4827"). */
export function randomPassword() {
  const L = 'abcdefghjkmnpqrstuvwxyz';
  let s = 'ABCDEFGHJKLMNPQRSTUVWXYZ'[randomInt(24)];
  for (let i = 0; i < 3; i++) s += L[randomInt(L.length)];
  for (let i = 0; i < 4; i++) s += String(randomInt(10));
  return s;
}

/** The branch to add to: the one asked for (if it is this owner's), else the first branch. */
export async function pickCenter(q: Query, workspaceId: string, centerId: unknown) {
  const { rows } = await q<{ id: string }>(`select id from records where workspace_id = $1 and kind = 'centers' order by updated_at`, [workspaceId]);
  const ids = rows.map((r) => r.id);
  return ids.includes(String(centerId ?? '')) ? String(centerId) : ids[0] ?? null;
}

export interface AppAccess {
  /** open: paid, free or billing not needed · trial: on the free trial · choose: pick a plan to start the trial ·
   *  ended: the trial is over · unpaid: no active plan · blocked: paused by Power My Tutor. */
  state: 'open' | 'trial' | 'choose' | 'ended' | 'unpaid' | 'blocked';
  daysLeft: number;
  endsAt: string | null;
  plan: string | null;
  trialDays: number;
  /** Paid by hand: until when, and days left once it's time to pay again (else null). */
  paidUntil?: string | null;
  renewIn?: number | null;
  /** Paid before and that time is over (not the free trial). */
  planEnded?: boolean;
}

/** Where the institute stands with its plan, for every app sign-in (Admin, teacher, parent). */
export async function accessFor(workspaceId: string): Promise<AppAccess> {
  const { query } = await db();
  const { rows: us } = await query<{ id: string; email: string; name: string; blocked: boolean | null }>(
    `select u.id, u.email, u.name, c.blocked from users u left join app_workspace_controls c on c.workspace_id = u.workspace_id
     where u.workspace_id = $1 order by u.created_at limit 1`,
    [workspaceId],
  );
  const o = us[0];
  const base = { daysLeft: 0, endsAt: null, plan: null, trialDays: 5 };
  if (!o) return { state: 'unpaid', ...base };
  if (o.blocked) return { state: 'blocked', ...base };
  const su = { id: o.id, email: o.email, name: o.name, role: 'owner', workspaceId, emailVerified: true };
  const b = await billingFor(su);
  const t = {
    daysLeft: b.trial.daysLeft,
    endsAt: b.trial.endsAt,
    plan: b.plan,
    trialDays: b.trial.days,
    paidUntil: b.prepaid?.until ?? null,
    renewIn: b.prepaid?.remind ? b.prepaid.daysLeft : null,
    planEnded: Boolean(b.prepaid?.ended),
  };
  if (b.status === 'trialing') return { state: 'trial', ...t };
  if (!gateFor(su, b)) return { state: 'open', ...t };
  if (b.trial.available) return { state: 'choose', ...t };
  return { state: b.trial.ended ? 'ended' : 'unpaid', ...t };
}
