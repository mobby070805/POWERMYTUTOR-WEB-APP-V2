import type { NextRequest } from 'next/server';
import { billingFor, gateFor, nextPath } from '@/lib/server/access';
import { getSession, isAdmin, json } from '@/lib/server/auth';

export const dynamic = 'force-dynamic';

/** The signed-in user, the gate they're at and where to go next — for the verify and billing pages. */
export async function GET(req: NextRequest) {
  const user = await getSession(req);
  if (!user) return json({ error: 'Sign in required.' }, 401);
  const billing = await billingFor(user);
  return json({
    user: { id: user.id, email: user.email, name: user.name, role: user.role, admin: user.emailVerified && isAdmin(user.email), emailVerified: user.emailVerified },
    workspaceId: user.workspaceId,
    gate: gateFor(user, billing),
    next: await nextPath(user),
    billing,
  });
}
