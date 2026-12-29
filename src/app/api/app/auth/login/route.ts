import type { NextRequest } from 'next/server';
import { EMAIL, json, sameOrigin } from '@/lib/server/auth';
import { APP_WEB_COOKIE, APP_WEB_DAYS, APP_WEB_KIDS, appUserFromToken, portalToken, webKids, appAllowAttempt, appAttemptKeys, appClearAttempts, createAppSession, verifyAppAccount, verifyWebsiteAccount } from '@/lib/server/appAuth';

export const dynamic = 'force-dynamic';

/**
 * Mobile app sign-in. Body:
 *   { door: 'owner', email, password }                       → owner or super admin (website account)
 *   { door: 'teacher' | 'family', code, login, password }     → app account made by the institute
 * Returns { token, role }. With { web: true } (teacher / parent signing in on the web app) the token goes
 * into an http-only cookie instead and is not returned. A parent adding another child on the web sends
 * { addChild: true }: the child signed in before is kept (another http-only cookie), to switch back.
 */
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const door = String(body?.door ?? '');
  const password = String(body?.password ?? '');
  if (!password || password.length > 200) return json({ error: 'Enter your password.' }, 400);

  if (door === 'owner') {
    const email = String(body?.email ?? '').trim().toLowerCase();
    if (!EMAIL.test(email)) return json({ error: 'Enter a valid email address.' }, 400);
    const keys = appAttemptKeys(req, email);
    for (const k of keys) if (!(await appAllowAttempt(k))) return json({ error: 'Too many tries. Please wait 15 minutes.' }, 429);
    const r = await verifyWebsiteAccount(email, password);
    if (!r.ok) {
      if (r.reason === 'google') return json({ error: 'This account signs in with Google. Google sign-in is coming to the app soon; use the website for now.' }, 400);
      return json({ error: 'Wrong email or password.' }, 401);
    }
    await appClearAttempts(keys);
    const token = await createAppSession({ role: r.role, subjectKind: 'user', subjectId: r.id, workspaceId: r.workspaceId }, req);
    return json({ token, role: r.role });
  }

  if (door === 'teacher' || door === 'family') {
    const code = String(body?.code ?? '').trim();
    const login = String(body?.login ?? '').trim();
    if (!code || !login) return json({ error: 'Enter the institute code and your login.' }, 400);
    const keys = appAttemptKeys(req, `${code}:${login}`);
    for (const k of keys) if (!(await appAllowAttempt(k))) return json({ error: 'Too many tries. Please wait 15 minutes.' }, 429);
    const r = await verifyAppAccount(code, door, login, password);
    if (!r.ok) {
      if (r.reason === 'code') return json({ error: 'No institute has this code. Check it with your institute.' }, 404);
      if (r.reason === 'inactive') return json({ error: 'This login is switched off. Please contact your institute.' }, 403);
      return json({ error: 'Wrong login or password. Your institute can reset it for you.' }, 401);
    }
    await appClearAttempts(keys);
    if (body?.web === true && !sameOrigin(req)) return json({ error: 'Not allowed.' }, 403);
    const token = await createAppSession({ role: r.role, subjectKind: 'account', subjectId: r.id, workspaceId: r.workspaceId }, req);
    if (body?.web === true) {
      const res = json({ ok: true, role: r.role });
      const opts = { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax' as const, path: '/', expires: new Date(Date.now() + APP_WEB_DAYS * 86400_000) };
      res.cookies.set(APP_WEB_COOKIE, token, opts);
      // A parent's other children on this browser: kept only when adding a child, never for teachers.
      let kids: string[] = [];
      if (r.role === 'family' && body.addChild === true) {
        const cur = portalToken(req);
        const all = [...webKids(req).filter((t) => t !== cur), ...(cur ? [cur] : [])];
        for (const t of all) {
          const u = await appUserFromToken(t);
          if (u?.role === 'family' && u.subjectId !== r.id) kids.push(t);
        }
        kids = kids.slice(-5);
      }
      if (kids.length) res.cookies.set(APP_WEB_KIDS, kids.join('.'), opts);
      else res.cookies.set(APP_WEB_KIDS, '', { ...opts, expires: new Date(0) });
      return res;
    }
    return json({ token, role: r.role });
  }

  return json({ error: 'Unknown sign-in type.' }, 400);
}
