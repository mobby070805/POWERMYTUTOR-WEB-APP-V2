import type { NextRequest } from 'next/server';
import { json, sameOrigin } from '@/lib/server/auth';
import { APP_WEB_COOKIE, APP_WEB_DAYS, APP_WEB_KIDS, appUserFromToken, getAppUser, instituteName, portalToken, webKids } from '@/lib/server/appAuth';

export const dynamic = 'force-dynamic';

/**
 * Web portal only: a parent's children signed in on this browser (like the phone app's child switcher).
 *   GET               → { current: Child, others: Child[] }
 *   POST { login }    → switches to that child (the current one is kept to switch back)
 * Tokens stay in http-only cookies and are never sent to the page.
 */
interface Child { login: string; name: string; institute: string }

async function load(req: NextRequest) {
  if (req.headers.get('x-pmt-portal') !== '1') return null;
  const me = await getAppUser(req);
  const cur = portalToken(req);
  if (!me || me.role !== 'family' || !cur) return null;
  const others: (Child & { token: string })[] = [];
  const seen = new Set([me.subjectId]);
  for (const t of webKids(req)) {
    if (t === cur) continue;
    const u = await appUserFromToken(t);
    if (u?.role === 'family' && !seen.has(u.subjectId)) {
      seen.add(u.subjectId);
      others.push({ token: t, login: u.login, name: u.name, institute: await instituteName(u.workspaceId) });
    }
  }
  return { me, cur, current: { login: me.login, name: me.name, institute: await instituteName(me.workspaceId) }, others };
}

export async function GET(req: NextRequest) {
  const s = await load(req);
  if (!s) return json({ error: 'Please sign in again.' }, 401);
  return json({ current: s.current, others: s.others.map(({ token: _t, ...c }) => c) });
}

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: 'Not allowed.' }, 403);
  const s = await load(req);
  if (!s) return json({ error: 'Please sign in again.' }, 401);
  const b = (await req.json().catch(() => null)) as { login?: unknown } | null;
  const login = String(b?.login ?? '');
  const to = s.others.find((o) => o.login === login);
  if (!to) return json({ error: 'That child isn’t signed in on this browser. Add them again.' }, 404);
  const opts = { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax' as const, path: '/', expires: new Date(Date.now() + APP_WEB_DAYS * 86400_000) };
  const res = json({ ok: true });
  res.cookies.set(APP_WEB_COOKIE, to.token, opts);
  res.cookies.set(APP_WEB_KIDS, [...s.others.filter((o) => o !== to).map((o) => o.token), s.cur].join('.'), opts);
  return res;
}
