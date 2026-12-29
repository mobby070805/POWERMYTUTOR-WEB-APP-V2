import { NextResponse, type NextRequest } from 'next/server';

const SESSION_COOKIE = 'pmt_session';
/** Reachable without signing in. API routes check the session themselves. */
const PUBLIC = ['/login', '/app-login', '/family', '/teach', '/signup', '/forgot-password', '/reset-password', '/c', '/d', '/r', '/api'];

/**
 * - A center's parent address (e.g. parents.ramtuitioncenter.com, pointed here by CNAME) only ever
 *   shows the parent portal.
 * - Everywhere else, pages need a session cookie; without one you land on the login page.
 *   (The cookie is fully checked by the API; this just avoids flashing app screens.)
 */
export function middleware(req: NextRequest) {
  const host = (req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? '').split(':')[0].toLowerCase();
  const { pathname, search } = req.nextUrl;

  if (host.startsWith('parents.')) {
    if (pathname === '/parent') return NextResponse.next();
    const url = req.nextUrl.clone();
    url.pathname = '/parent';
    url.search = '';
    return NextResponse.rewrite(url);
  }

  // One address for the app (APP_URL, e.g. https://app.powermytutor.com): the session cookie belongs
  // to a single host, so any other address (like the *.up.railway.app one) forwards there. API routes
  // are left alone so health checks and webhooks keep answering on every address.
  const canonical = appHost();
  if (canonical && host !== canonical && host !== 'localhost' && host !== '127.0.0.1' && !pathname.startsWith('/api/')) {
    // Any host that isn't ours is a center's own address (results.yourcenter.com, pointed here by
    // DNS): it only ever shows that center's results page and the result links on it.
    if (!host.endsWith('.up.railway.app') && !host.endsWith('powermytutor.com')) {
      if (pathname.startsWith('/r/')) return NextResponse.next(); // old single-result links
      const url = req.nextUrl.clone();
      url.pathname = `/d/${host}`; // keeps ?batch=…&type=…&test=…
      // Tell the app shell this is a public page (the browser's path is just "/"), so it never
      // tries to load a signed-in account here.
      const headers = new Headers(req.headers);
      headers.set('x-pmt-public', '1');
      return NextResponse.rewrite(url, { request: { headers } });
    }
    const url = req.nextUrl.clone();
    url.protocol = 'https:';
    url.host = canonical;
    url.port = '';
    return NextResponse.redirect(url, 308);
  }

  const signedIn = Boolean(req.cookies.get(SESSION_COOKIE)?.value);
  if (pathname === '/') return NextResponse.redirect(new URL(signedIn ? '/dashboard' : '/login', req.url));
  if (PUBLIC.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return NextResponse.next();
  if (!signedIn) {
    const url = new URL('/login', req.url);
    url.searchParams.set('next', pathname + search);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

function appHost() {
  try {
    return process.env.APP_URL ? new URL(process.env.APP_URL).host.toLowerCase() : '';
  } catch {
    return '';
  }
}

export const config = {
  // Pages only — skip Next internals and static files.
  matcher: ['/((?!_next/|.*\\..*).*)'],
};
