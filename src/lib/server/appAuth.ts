/**
 * Sign-in for the mobile app (server only).
 *
 * The app sends `Authorization: Bearer <token>`. Tokens live in app_sessions (only the SHA-256 is
 * stored), separate from the website's cookie sessions. Website accounts (owners, super admins) are
 * only READ from `users`; teachers and parents/students are app_accounts rows.
 *
 * Roles: owner · teacher · family (one shared login per child). The Super Admin (our company)
 * stays on the website (/admin) only, so in the app every website account is an institute owner.
 */
import { createHash, randomBytes } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { SESSION_COOKIE, getSession, json, newId, sameOrigin, verifyPassword } from './auth';
import { db } from './db';
import { ensureNotifier, firstSignIn } from './appNotify';
import { loadRegion, teacherLogin } from './appRegion';

export type AppRole = 'owner' | 'teacher' | 'family';

const TOKEN_DAYS = 60;
const sha = (s: string) => createHash('sha256').update(s).digest('hex');

export interface AppUser {
  role: AppRole;
  subjectKind: 'user' | 'account';
  subjectId: string;
  workspaceId: string;
  name: string;
  /** Email for owners and super admins; mobile number or student ID for app accounts. */
  login: string;
  links: Record<string, unknown>;
  /** Owners: has the website account's email been confirmed? (Always true for app accounts.) */
  emailVerified: boolean;
}

function clientIp(req: NextRequest) {
  return (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || req.headers.get('x-real-ip') || '';
}

/** Allows `max` attempts per key per window (app_login_attempts); false when the limit is hit. */
export async function appAllowAttempt(key: string, max = 10, windowMinutes = 15) {
  const { query } = await db();
  const { rows } = await query<{ count: number }>(
    `insert into app_login_attempts (key, count, window_start) values ($1, 1, now())
     on conflict (key) do update set
       count = case when app_login_attempts.window_start < now() - make_interval(mins => $2) then 1 else app_login_attempts.count + 1 end,
       window_start = case when app_login_attempts.window_start < now() - make_interval(mins => $2) then now() else app_login_attempts.window_start end
     returning count`,
    [key, windowMinutes],
  );
  return Number(rows[0]?.count ?? 0) <= max;
}

/** How many attempts `key` has in its current window, without counting a new one. */
export async function appAttemptCount(key: string, windowMinutes = 15) {
  const { rows } = await (await db()).query<{ count: number }>(
    `select count from app_login_attempts where key = $1 and window_start >= now() - make_interval(mins => $2)`,
    [key, windowMinutes],
  );
  return Number(rows[0]?.count ?? 0);
}

export async function appClearAttempts(keys: string[]) {
  await (await db()).query(`delete from app_login_attempts where key = any($1)`, [keys]);
}

export function appAttemptKeys(req: NextRequest, who: string) {
  return [`who:${who.toLowerCase()}`, `ip:${clientIp(req)}`];
}

export async function createAppSession(u: Omit<AppUser, 'name' | 'login' | 'links' | 'emailVerified'>, req: NextRequest) {
  const token = randomBytes(32).toString('base64url');
  await (await db()).query(
    `insert into app_sessions (token_hash, subject_kind, subject_id, workspace_id, role, expires_at, device) values ($1, $2, $3, $4, $5, $6, $7)`,
    [sha(token), u.subjectKind, u.subjectId, u.workspaceId, u.role, new Date(Date.now() + TOKEN_DAYS * 86400_000).toISOString(), (req.headers.get('user-agent') ?? '').slice(0, 200)],
  );
  return token;
}

function bearer(req: NextRequest) {
  const h = req.headers.get('authorization') ?? '';
  const m = /^Bearer\s+(\S{20,100})$/i.exec(h);
  return m ? m[1] : null;
}

/**
 * Teachers and parents signed in on the WEB keep their app token in an http-only cookie. It is read only
 * when the web portal asks for it with the x-pmt-portal header (other sites can't send that header, and
 * the Admin's own web pages never send it, so an Admin and a parent in one browser don't mix).
 */
export const APP_WEB_COOKIE = 'pmt_app';
/** A parent's other children signed in on this browser (their tokens, http-only, like the phone's secure storage). */
export const APP_WEB_KIDS = 'pmt_app_kids';
export const webKids = (req: NextRequest) => (req.cookies.get(APP_WEB_KIDS)?.value ?? '').split('.').filter((t) => /^[\w-]{20,100}$/.test(t)).slice(0, 6);
export const portalToken = (req: NextRequest) => webToken(req);
export const APP_WEB_DAYS = TOKEN_DAYS;
function webToken(req: NextRequest) {
  if (req.headers.get('x-pmt-portal') !== '1') return null;
  if (req.method !== 'GET' && req.method !== 'HEAD' && !sameOrigin(req)) return null;
  const v = req.cookies.get(APP_WEB_COOKIE)?.value ?? '';
  return /^\S{20,100}$/.test(v) ? v : null;
}
const tokenOf = (req: NextRequest) => bearer(req) ?? webToken(req);

/** The signed-in app user for this request, or null. */
export async function getAppUser(req: NextRequest): Promise<AppUser | null> {
  const token = tokenOf(req);
  if (!token) return req.headers.get('x-pmt-portal') === '1' ? null : webOwner(req);
  return appUserFromToken(token);
}

/** The app user a sign-in token belongs to, or null when it has ended. */
export async function appUserFromToken(token: string): Promise<AppUser | null> {
  ensureNotifier();
  const { query } = await db();
  const { rows } = await query<{ subject_kind: 'user' | 'account'; subject_id: string; workspace_id: string; role: AppRole; last_seen_at: string }>(
    `select subject_kind, subject_id, workspace_id, role, last_seen_at from app_sessions where token_hash = $1 and expires_at > now()`,
    [sha(token)],
  );
  const s = rows[0];
  if (!s) return null;
  // The institute's country / time zone, so "today", money and phone checks are theirs.
  await loadRegion(s.workspace_id, query);
  if (Date.now() - new Date(s.last_seen_at).getTime() > 3600_000) {
    query(`update app_sessions set last_seen_at = now(), expires_at = $2 where token_hash = $1`, [sha(token), new Date(Date.now() + TOKEN_DAYS * 86400_000).toISOString()]).catch(() => undefined);
  }
  if (s.subject_kind === 'user') {
    const { rows: us } = await query<{ email: string; name: string; workspace_id: string; verified: boolean }>(
      `select email, name, workspace_id, (email_verified_at is not null) as verified from users where id = $1`,
      [s.subject_id],
    );
    const u = us[0];
    if (!u) return null;
    return { role: 'owner', subjectKind: 'user', subjectId: s.subject_id, workspaceId: u.workspace_id, name: u.name, login: u.email, links: {}, emailVerified: Boolean(u.verified) };
  }
  const { rows: as } = await query<{ role: AppRole; login: string; display_name: string; links: unknown; active: boolean; workspace_id: string }>(
    `select role, login, display_name, links, active, workspace_id from app_accounts where id = $1`,
    [s.subject_id],
  );
  const a = as[0];
  if (!a || !a.active) return null;
  const links = (typeof a.links === 'string' ? JSON.parse(a.links) : a.links) as Record<string, unknown>;
  return { role: a.role, subjectKind: 'account', subjectId: s.subject_id, workspaceId: a.workspace_id, name: a.display_name, login: a.login, links, emailVerified: true };
}

/**
 * The web app (app.powermytutor.com) uses the same app routes for the features it shares with the phone
 * app. There the Admin is signed in with the website's own cookie session (read only here), so that
 * session counts as the institute's owner, exactly like an owner signed in on the phone. Requests that
 * change something must come from the website itself (no other site can make the browser send them).
 */
async function webOwner(req: NextRequest): Promise<AppUser | null> {
  if (req.method !== 'GET' && req.method !== 'HEAD' && !sameOrigin(req)) return null;
  const u = await getSession(req);
  if (!u) return null;
  ensureNotifier();
  await loadRegion(u.workspaceId);
  return { role: 'owner', subjectKind: 'user', subjectId: u.id, workspaceId: u.workspaceId, name: u.name, login: u.email, links: {}, emailVerified: u.emailVerified };
}

const PUSH_TOKEN = /^Expo(nent)?PushToken\[[\w-]{10,200}\]$/;

/**
 * Sign-out of this phone. Also stops this phone's notifications on the server (the phone sends its push
 * token), so a phone whose own "stop notifications" call failed doesn't keep getting them.
 */
export async function destroyAppSession(req: NextRequest, pushToken?: unknown) {
  const token = tokenOf(req);
  if (!token) return;
  const { query } = await db();
  const { rows } = await query<{ subject_kind: string; subject_id: string }>(`delete from app_sessions where token_hash = $1 returning subject_kind, subject_id`, [sha(token)]);
  const s = rows[0];
  if (s && typeof pushToken === 'string' && PUSH_TOKEN.test(pushToken)) {
    await query(`delete from app_push_tokens where token = $1 and subject_kind = $2 and subject_id = $3`, [pushToken, s.subject_kind, s.subject_id]);
  }
}

/**
 * "Sign out of all other phones": ends every other app sign-in of this person and stops notifications to
 * every phone except this one (lost or old phones). This phone stays signed in. App sign-ins only; the
 * website's own sign-ins are not changed. Returns how many other phones were signed out.
 */
export async function destroyOtherAppSessions(req: NextRequest, user: AppUser, keepPushToken?: unknown) {
  const token = tokenOf(req);
  if (!token) {
    // The Admin on the website: every phone signs out and stops getting notifications, and so do their
    // other website sign-ins; this browser stays signed in.
    const web = req.cookies.get(SESSION_COOKIE)?.value ?? '';
    if (user.subjectKind !== 'user' || !web) return 0;
    const { query } = await db();
    const { rows } = await query<{ token_hash: string }>(`delete from app_sessions where subject_kind = 'user' and subject_id = $1 returning token_hash`, [user.subjectId]);
    const { rows: w } = await query<{ token_hash: string }>(`delete from sessions where user_id = $1 and token_hash <> $2 returning token_hash`, [user.subjectId, sha(web)]);
    await query(`delete from app_push_tokens where subject_kind = 'user' and subject_id = $1`, [user.subjectId]);
    return rows.length + w.length;
  }
  const { query } = await db();
  const { rows } = await query<{ token_hash: string }>(
    `delete from app_sessions where subject_kind = $1 and subject_id = $2 and token_hash <> $3 returning token_hash`,
    [user.subjectKind, user.subjectId, sha(token)],
  );
  const keep = typeof keepPushToken === 'string' && PUSH_TOKEN.test(keepPushToken) ? keepPushToken : '';
  await query(`delete from app_push_tokens where subject_kind = $1 and subject_id = $2 and token <> $3`, [user.subjectKind, user.subjectId, keep]);
  return rows.length;
}

/** For app API routes: the signed-in user with one of the allowed roles, or the response to send. */
export async function requireAppRole(req: NextRequest, roles: AppRole[]) {
  const user = await getAppUser(req);
  if (!user) return { error: json({ error: 'Please sign in again.' }, 401) };
  if (!roles.includes(user.role)) return { error: json({ error: 'Not allowed.' }, 403) };
  return { user };
}

/** Owner / super admin sign-in with a website account (email + password). Reads `users` only. */
export async function verifyWebsiteAccount(email: string, password: string) {
  const { rows } = await (await db()).query<{ id: string; workspace_id: string; password_hash: string | null; email_verified_at: string | null }>(
    `select id, workspace_id, password_hash, email_verified_at from users where email = $1`,
    [email.toLowerCase()],
  );
  const u = rows[0];
  if (!u) return { ok: false as const, reason: 'wrong' as const };
  if (!u.password_hash) return { ok: false as const, reason: 'google' as const };
  if (!(await verifyPassword(password, u.password_hash))) return { ok: false as const, reason: 'wrong' as const };
  return { ok: true as const, id: u.id, workspaceId: u.workspace_id, role: 'owner' as AppRole };
}

/** Teacher / family sign-in: institute code + login (mobile or student ID) + password. */
export async function verifyAppAccount(code: string, role: 'teacher' | 'family', login: string, password: string) {
  const { query } = await db();
  const { rows: ws } = await query<{ workspace_id: string }>(`select workspace_id from app_institute_codes where code = $1`, [code.trim().toUpperCase()]);
  const workspaceId = ws[0]?.workspace_id;
  if (!workspaceId) return { ok: false as const, reason: 'code' as const };
  await loadRegion(workspaceId, query);
  const { rows } = await query<{ id: string; password_hash: string; active: boolean; last_login_at: string | null; display_name: string }>(
    `select id, password_hash, active, last_login_at, display_name from app_accounts where workspace_id = $1 and role = $2 and login = $3`,
    [workspaceId, role, role === 'teacher' ? teacherLogin(workspaceId, login) : login.trim()],
  );
  const a = rows[0];
  if (!a || !(await verifyPassword(password, a.password_hash))) return { ok: false as const, reason: 'wrong' as const };
  if (!a.active) return { ok: false as const, reason: 'inactive' as const };
  query(`update app_accounts set last_login_at = now() where id = $1`, [a.id]).catch(() => undefined);
  // Tell the Admin when a family starts using the app (grouped into one note per day).
  if (role === 'family' && !a.last_login_at) void firstSignIn(workspaceId, a.display_name).catch(() => undefined);
  return { ok: true as const, id: a.id, workspaceId, role };
}

/** Records a Super Admin action or view (who, what, which client). */
export async function audit(actor: string, action: string, workspaceId: string | null, detail: Record<string, unknown> = {}) {
  await (await db()).query(`insert into app_audit_log (id, actor, action, workspace_id, detail) values ($1, $2, $3, $4, $5)`, [
    newId('aud'),
    actor,
    action,
    workspaceId,
    JSON.stringify(detail),
  ]);
}

/** The institute's display name: its first center's name, else the workspace name. */
export async function instituteName(workspaceId: string) {
  const { query } = await db();
  const { rows } = await query<{ name: string | null }>(
    `select coalesce((select r.data->>'name' from records r where r.workspace_id = w.id and r.kind = 'centers' order by r.data->>'name' limit 1), w.name) as name
       from workspaces w where w.id = $1`,
    [workspaceId],
  );
  return rows[0]?.name ?? '';
}
