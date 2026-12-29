/**
 * Server-only Google Calendar + Meet integration (OAuth 2.0 web flow, Calendar API v3).
 *
 * The connected account's refresh token is kept in an encrypted, httpOnly cookie (AES-256-GCM),
 * so it never reaches page scripts and only the browser that connected can use it. With the
 * Phase 1 database it moves to a per-center table.
 *
 * Env:
 *   GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET  OAuth client (type "Web application") from Google Cloud
 *   GOOGLE_TOKEN_SECRET                      long random string used to encrypt the token cookie
 *   GOOGLE_REDIRECT_URI                      optional; defaults to <site>/api/google/callback
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import type { NextRequest } from 'next/server';

export const TOKEN_COOKIE = 'pmt_google';
export const STATE_COOKIE = 'pmt_google_state';
const SCOPES = ['openid', 'email', 'https://www.googleapis.com/auth/calendar.events'];

const env = (k: string) => process.env[k]?.trim() ?? '';

export function googleConfig() {
  return { clientId: env('GOOGLE_CLIENT_ID'), clientSecret: env('GOOGLE_CLIENT_SECRET'), secret: env('GOOGLE_TOKEN_SECRET') };
}

export function isGoogleConfigured() {
  const c = googleConfig();
  return Boolean(c.clientId && c.clientSecret && c.secret.length >= 16);
}

/** The site's public origin, honouring Railway's proxy headers. */
export function siteOrigin(req: NextRequest) {
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? req.nextUrl.host;
  const proto = req.headers.get('x-forwarded-proto') ?? req.nextUrl.protocol.replace(':', '');
  return `${proto}://${host}`;
}

export function redirectUri(req: NextRequest) {
  return env('GOOGLE_REDIRECT_URI') || `${siteOrigin(req)}/api/google/callback`;
}

/* ---------------------------- token cookie crypto ---------------------------- */

function key() {
  return createHash('sha256').update(googleConfig().secret).digest();
}

export function seal(value: unknown) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url');
}

export function unseal<T>(token: string | undefined): T | null {
  if (!token) return null;
  try {
    const raw = Buffer.from(token, 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', key(), raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    return JSON.parse(Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8')) as T;
  } catch {
    return null;
  }
}

export interface StoredGoogle {
  refreshToken: string;
  email: string;
}

export function readConnection(req: NextRequest) {
  return unseal<StoredGoogle>(req.cookies.get(TOKEN_COOKIE)?.value);
}

export const cookieOptions = (maxAgeSeconds: number) => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/',
  maxAge: maxAgeSeconds,
});

/* --------------------------------- OAuth flow -------------------------------- */

export function authUrl(state: string, redirect: string) {
  const q = new URLSearchParams({
    client_id: googleConfig().clientId,
    redirect_uri: redirect,
    response_type: 'code',
    scope: SCOPES.join(' '),
    access_type: 'offline',
    // Forces a refresh token even if the account connected before.
    prompt: 'consent',
    include_granted_scopes: 'true',
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

async function tokenRequest(params: Record<string, string>) {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: googleConfig().clientId, client_secret: googleConfig().clientSecret, ...params }),
    cache: 'no-store',
  });
  const json = (await res.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; error?: string; error_description?: string };
  if (!res.ok || !json.access_token) throw new Error(json.error_description || json.error || `Google token error ${res.status}`);
  return json;
}

export async function exchangeCode(code: string, redirect: string) {
  const t = await tokenRequest({ code, redirect_uri: redirect, grant_type: 'authorization_code' });
  const info = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
    headers: { Authorization: `Bearer ${t.access_token}` },
    cache: 'no-store',
  }).then((r) => r.json() as Promise<{ email?: string }>);
  if (!t.refresh_token) throw new Error('Google did not return offline access. Remove the app from your Google account’s third-party access and connect again.');
  return { refreshToken: t.refresh_token, email: info.email ?? '' };
}

/* ------------------------------- Sign in with Google ------------------------------- */
// Only openid/email/profile — non-sensitive scopes, so sign-in needs no Google app review and
// never shows the "unverified app" screen. Calendar access is asked for separately, later.

export const LOGIN_STATE_COOKIE = 'pmt_google_login';

export function signInUrl(state: string, redirect: string) {
  const q = new URLSearchParams({
    client_id: googleConfig().clientId,
    redirect_uri: redirect,
    response_type: 'code',
    scope: 'openid email profile',
    prompt: 'select_account',
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

export interface GoogleProfile {
  sub: string;
  email: string;
  emailVerified: boolean;
  name: string;
}

/** Trades the sign-in code for the Google account's id, email and name (straight from Google over TLS). */
export async function signInProfile(code: string, redirect: string): Promise<GoogleProfile> {
  const t = await tokenRequest({ code, redirect_uri: redirect, grant_type: 'authorization_code' });
  const res = await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: `Bearer ${t.access_token}` } });
  const info = (await res.json().catch(() => ({}))) as { sub?: string; email?: string; email_verified?: boolean; name?: string };
  if (!res.ok || !info.sub || !info.email) throw new Error('Google did not share the account’s email.');
  return { sub: info.sub, email: info.email.toLowerCase(), emailVerified: info.email_verified === true, name: info.name ?? '' };
}

export async function accessToken(refreshToken: string) {
  return (await tokenRequest({ refresh_token: refreshToken, grant_type: 'refresh_token' })).access_token!;
}

export async function revoke(token: string) {
  await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, { method: 'POST' }).catch(() => undefined);
}

/* ------------------------------- Calendar events ------------------------------ */

export interface ClassEventInput {
  summary: string;
  description: string;
  weekdays: number[]; // 0 = Sunday … 6 = Saturday
  startTime: string; // HH:MM
  endTime: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD or ''
  timeZone: string;
  meet: boolean;
  attendees: string[];
}

const BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

/** First date on or after `from` that falls on one of the batch's weekdays. */
export function firstSession(from: string, weekdays: number[]) {
  const [y, m, d] = from.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  for (let i = 0; i < 7; i++) {
    if (weekdays.includes(date.getUTCDay())) break;
    date.setUTCDate(date.getUTCDate() + 1);
  }
  return date.toISOString().slice(0, 10);
}

export async function createClassEvent(refreshToken: string, input: ClassEventInput) {
  const token = await accessToken(refreshToken);
  const first = firstSession(input.startDate, input.weekdays);
  const rule = [`FREQ=WEEKLY`, `BYDAY=${[...input.weekdays].sort().map((w) => BYDAY[w]).join(',')}`];
  // UNTIL is in UTC; the last day's end is close enough for weekly classes.
  if (input.endDate) rule.push(`UNTIL=${input.endDate.replace(/-/g, '')}T235959Z`);

  const body = {
    summary: input.summary,
    description: input.description,
    start: { dateTime: `${first}T${input.startTime}:00`, timeZone: input.timeZone },
    end: { dateTime: `${first}T${input.endTime}:00`, timeZone: input.timeZone },
    recurrence: [`RRULE:${rule.join(';')}`],
    attendees: input.attendees.map((email) => ({ email })),
    guestsCanInviteOthers: false,
    reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 15 }] },
    ...(input.meet
      ? { conferenceData: { createRequest: { requestId: randomBytes(12).toString('hex'), conferenceSolutionKey: { type: 'hangoutsMeet' } } } }
      : {}),
  };

  const res = await fetch(
    'https://www.googleapis.com/calendar/v3/calendars/primary/events?conferenceDataVersion=1&sendUpdates=all',
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      cache: 'no-store',
    },
  );
  const json = (await res.json().catch(() => ({}))) as {
    id?: string;
    htmlLink?: string;
    hangoutLink?: string;
    conferenceData?: { entryPoints?: { entryPointType?: string; uri?: string }[] };
    error?: { message?: string };
  };
  if (!res.ok || !json.id) throw new Error(json.error?.message || `Google Calendar error ${res.status}`);
  const meetLink = json.hangoutLink ?? json.conferenceData?.entryPoints?.find((e) => e.entryPointType === 'video')?.uri ?? '';
  return { eventId: json.id, calendarLink: json.htmlLink ?? '', meetLink, firstSession: first };
}
