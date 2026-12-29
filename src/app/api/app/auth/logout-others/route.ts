import type { NextRequest } from 'next/server';
import { json } from '@/lib/server/auth';
import { destroyOtherAppSessions, requireAppRole } from '@/lib/server/appAuth';

export const dynamic = 'force-dynamic';

/**
 * "Sign out of all other phones" (admin, teacher, parent): every other app sign-in of this person ends and
 * other phones stop getting notifications. This phone stays signed in. Body: { pushToken? } (this phone's).
 */
export async function POST(req: NextRequest) {
  const auth = await requireAppRole(req, ['owner', 'teacher', 'family']);
  if (auth.error) return auth.error;
  const b = (await req.json().catch(() => null)) as { pushToken?: unknown } | null;
  const signedOut = await destroyOtherAppSessions(req, auth.user, b?.pushToken);
  return json({ ok: true, signedOut });
}
