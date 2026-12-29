import { randomBytes } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { appOrigin } from '@/lib/server/auth';
import { LOGIN_STATE_COOKIE, cookieOptions, isGoogleConfigured, seal, signInUrl } from '@/lib/google/server';

export const dynamic = 'force-dynamic';

const SAFE = /^\/(?!\/)[\w\-/?=&%.]*$/;

/** "Continue with Google": remember where to return and a one-time state, then off to Google. */
export function GET(req: NextRequest) {
  const origin = appOrigin(req);
  if (!isGoogleConfigured()) return NextResponse.redirect(`${origin}/login?error=google_off`);
  const next = req.nextUrl.searchParams.get('next') ?? '';
  const state = randomBytes(24).toString('base64url');
  const res = NextResponse.redirect(signInUrl(state, `${origin}/api/auth/google/callback`));
  res.cookies.set(LOGIN_STATE_COOKIE, seal({ state, next: SAFE.test(next) ? next : '' }), cookieOptions(600));
  return res;
}
