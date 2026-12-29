import type { NextRequest } from 'next/server';
import { getSession, json } from '@/lib/server/auth';
import { db } from '@/lib/server/db';

export const dynamic = 'force-dynamic';

/** When this workspace last changed — lets an open tab notice edits made by other staff. */
export async function GET(req: NextRequest) {
  const user = await getSession(req);
  if (!user) return json({ error: 'Sign in required.' }, 401);
  const { rows } = await (await db()).query<{ updated_at: string }>(`select updated_at from workspaces where id = $1`, [user.workspaceId]);
  return json({ updatedAt: new Date(rows[0]?.updated_at ?? 0).toISOString() });
}
