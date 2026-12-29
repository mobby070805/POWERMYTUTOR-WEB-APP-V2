import { NextResponse, type NextRequest } from 'next/server';
import { STATE_COOKIE, TOKEN_COOKIE, cookieOptions, exchangeCode, redirectUri, seal, siteOrigin, unseal } from '@/lib/google/server';

export const dynamic = 'force-dynamic';

/** Google sends the user back here after consent; we keep the refresh token in an encrypted cookie. */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const saved = unseal<{ state: string; back: string }>(req.cookies.get(STATE_COOKIE)?.value);
  const back = saved?.back ?? '/settings';
  const done = (status: string, extra = '') => {
    const url = new URL(`${back}${back.includes('?') ? '&' : '?'}google=${status}${extra}`, siteOrigin(req));
    const res = NextResponse.redirect(url);
    res.cookies.delete(STATE_COOKIE);
    return res;
  };

  if (q.get('error')) return done('cancelled');
  if (!saved || q.get('state') !== saved.state || !q.get('code')) return done('failed', '&reason=state');

  try {
    const conn = await exchangeCode(q.get('code')!, redirectUri(req));
    const res = done('connected');
    res.cookies.set(TOKEN_COOKIE, seal(conn), cookieOptions(180 * 24 * 3600));
    return res;
  } catch (e) {
    return done('failed', `&reason=${encodeURIComponent(e instanceof Error ? e.message.slice(0, 160) : 'unknown')}`);
  }
}
