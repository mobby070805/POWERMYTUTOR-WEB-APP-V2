import { randomBytes } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { STATE_COOKIE, authUrl, cookieOptions, isGoogleConfigured, redirectUri, seal, siteOrigin } from '@/lib/google/server';

export const dynamic = 'force-dynamic';

/** Starts "Connect Google Calendar": sends the user to Google's consent screen. ?back=/path returns there afterwards. */
export function GET(req: NextRequest) {
  const back = req.nextUrl.searchParams.get('back') ?? '/settings';
  const safeBack = back.startsWith('/') && !back.startsWith('//') && !back.includes('\\') ? back : '/settings';
  if (!isGoogleConfigured()) {
    return NextResponse.redirect(new URL(`${safeBack}${safeBack.includes('?') ? '&' : '?'}google=not_configured`, siteOrigin(req)));
  }
  const state = randomBytes(16).toString('hex');
  const res = NextResponse.redirect(authUrl(state, redirectUri(req)));
  res.cookies.set(STATE_COOKIE, seal({ state, back: safeBack }), cookieOptions(10 * 60));
  return res;
}
