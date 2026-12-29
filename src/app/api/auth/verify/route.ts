import { NextResponse, type NextRequest } from 'next/server';
import { nextPath } from '@/lib/server/access';
import { appOrigin, consumeEmailToken, getSession } from '@/lib/server/auth';
import { db } from '@/lib/server/db';

export const dynamic = 'force-dynamic';

/** The link in the "confirm your email" message. */
export async function GET(req: NextRequest) {
  const origin = appOrigin(req);
  const userId = await consumeEmailToken(req.nextUrl.searchParams.get('token') ?? '', 'verify');
  if (!userId) return NextResponse.redirect(`${origin}/verify-email?link=expired`);
  await (await db()).query(`update users set email_verified_at = coalesce(email_verified_at, now()) where id = $1`, [userId]);
  const user = await getSession(req);
  // Opened in another browser (e.g. on the phone): confirmed — log in there, or carry on here.
  if (!user || user.id !== userId) return NextResponse.redirect(`${origin}/login?verified=1`);
  return NextResponse.redirect(`${origin}${await nextPath(user)}`);
}
