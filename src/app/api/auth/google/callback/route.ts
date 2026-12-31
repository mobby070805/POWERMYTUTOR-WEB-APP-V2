import { NextResponse, type NextRequest } from 'next/server';
import { nextPath } from '@/lib/server/access';
import { type SessionUser, appOrigin, createSession, newId, setSessionCookie } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { LOGIN_STATE_COOKIE, signInProfile, unseal } from '@/lib/google/server';

export const dynamic = 'force-dynamic';

interface UserRow {
  id: string;
  email: string;
  name: string;
  role: string;
  workspace_id: string;
  google_sub: string | null;
}

/**
 * Google sends the user back here. Matching order: the Google account we've seen before → an
 * existing account with the same (Google-verified) email, which gets linked → a brand-new customer
 * with an empty workspace.
 */
export async function GET(req: NextRequest) {
  const origin = appOrigin(req);
  const fail = (code: string) => {
    const res = NextResponse.redirect(`${origin}/login?error=${code}`);
    res.cookies.delete(LOGIN_STATE_COOKIE);
    return res;
  };
  const saved = unseal<{ state: string; next: string }>(req.cookies.get(LOGIN_STATE_COOKIE)?.value);
  const params = req.nextUrl.searchParams;
  if (params.get('error')) return fail('google_cancelled');
  if (!saved || !params.get('state') || saved.state !== params.get('state') || !params.get('code')) return fail('google_state');

  let profile;
  try {
    profile = await signInProfile(params.get('code')!, `${origin}/api/auth/google/callback`);
  } catch (e) {
    console.error('google sign-in', e);
    return fail('google_failed');
  }
  if (!profile.emailVerified) return fail('google_unverified');

  const { tx } = await db();
  const result = await tx(async (q) => {
    const bySub = await q<UserRow>(`select id, email, name, role, workspace_id, google_sub from users where google_sub = $1`, [profile.sub]);
    let user = bySub.rows[0];
    if (!user) {
      const byEmail = await q<UserRow & { email_verified_at: string | null }>(
        `select id, email, name, role, workspace_id, google_sub, email_verified_at from users where email = $1`,
        [profile.email],
      );
      user = byEmail.rows[0];
      // Same email but already tied to a different Google account: don't silently re-link.
      if (user?.google_sub && user.google_sub !== profile.sub) return { error: 'google_mismatch' as const };
      if (user) {
        // Never confirmed: whoever set that password didn't prove the inbox, so it stops working.
        if (!byEmail.rows[0].email_verified_at) {
          await q(`update users set password_hash = null where id = $1`, [user.id]);
          await q(`delete from sessions where user_id = $1`, [user.id]);
          await q(`delete from app_sessions where subject_kind = 'user' and subject_id = $1`, [user.id]);
        }
        await q(`update users set google_sub = $2, email_verified_at = coalesce(email_verified_at, now()) where id = $1`, [user.id, profile.sub]);
      }
    }
    if (!user) {
      if (process.env.ALLOW_SIGNUPS === 'false') return { error: 'signups_closed' as const };
      const workspaceId = newId('ws');
      const userId = newId('usr');
      const name = (profile.name || profile.email.split('@')[0]).slice(0, 80);
      await q(`insert into workspaces (id, name) values ($1, '')`, [workspaceId]);
      await q(
        `insert into users (id, workspace_id, email, name, password_hash, role, google_sub, email_verified_at, last_login_at)
         values ($1, $2, $3, $4, null, 'owner', $5, now(), now())`,
        [userId, workspaceId, profile.email, name, profile.sub],
      );
      user = { id: userId, email: profile.email, name, role: 'owner', workspace_id: workspaceId, google_sub: profile.sub };
    } else {
      await q(`update users set last_login_at = now() where id = $1`, [user.id]);
    }
    return { user, session: await createSession(user.id, req, q) };
  });
  if ('error' in result) return fail(result.error!);

  const u = result.user;
  const sessionUser: SessionUser = { id: u.id, email: u.email, name: u.name, role: u.role, workspaceId: u.workspace_id, emailVerified: true };
  const step = await nextPath(sessionUser);
  // Go back to the page they came from only once nothing is left to set up.
  const to = step === '/dashboard' && saved.next ? saved.next : step;
  const res = NextResponse.redirect(`${origin}${to}`);
  setSessionCookie(res, result.session.token, result.session.expires);
  res.cookies.delete(LOGIN_STATE_COOKIE);
  return res;
}
