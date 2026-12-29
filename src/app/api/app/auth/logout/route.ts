import type { NextRequest } from 'next/server';
import { json } from '@/lib/server/auth';
import { APP_WEB_COOKIE, APP_WEB_DAYS, APP_WEB_KIDS, appUserFromToken, destroyAppSession, webKids } from '@/lib/server/appAuth';

export const dynamic = 'force-dynamic';

/** Signs this phone out. Body (optional): { pushToken } → this phone's notifications stop too. */
export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => null)) as { pushToken?: unknown } | null;
  await destroyAppSession(req, b?.pushToken);
  // Web portal, a parent with other children signed in here: carry on as the next child (like the phone).
  if (req.headers.get('x-pmt-portal') === '1' && req.cookies.get(APP_WEB_COOKIE)) {
    const kids = webKids(req);
    while (kids.length) {
      const next = kids.pop()!;
      if ((await appUserFromToken(next))?.role !== 'family') continue;
      const res = json({ ok: true, switched: true });
      const opts = { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax' as const, path: '/', expires: new Date(Date.now() + APP_WEB_DAYS * 86400_000) };
      res.cookies.set(APP_WEB_COOKIE, next, opts);
      if (kids.length) res.cookies.set(APP_WEB_KIDS, kids.join('.'), opts);
      else res.cookies.set(APP_WEB_KIDS, '', { ...opts, expires: new Date(0) });
      return res;
    }
  }
  const res = json({ ok: true });
  // Web portal (teacher / parent): forget the sign-in cookies too.
  if (req.cookies.get(APP_WEB_COOKIE)) res.cookies.set(APP_WEB_COOKIE, '', { httpOnly: true, path: '/', expires: new Date(0) });
  if (req.cookies.get(APP_WEB_KIDS)) res.cookies.set(APP_WEB_KIDS, '', { httpOnly: true, path: '/', expires: new Date(0) });
  return res;
}
