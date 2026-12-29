import type { NextRequest } from 'next/server';
import { billingFor } from '@/lib/server/access';
import { getSession, json, sameOrigin } from '@/lib/server/auth';
import { confirmPrepaid } from '@/lib/server/prepaid';

export const dynamic = 'force-dynamic';

/** Back from Dodo: ask Dodo which payments went through, and add their time. Safe to repeat. */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: 'Bad origin.' }, 403);
  const user = await getSession(req);
  if (!user) return json({ error: 'Sign in required.' }, 401);
  const r = await confirmPrepaid(user.workspaceId);
  return json({ ...r, billing: await billingFor(user) });
}
