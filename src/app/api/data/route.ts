import type { NextRequest } from 'next/server';
import { billingFor, gateFor } from '@/lib/server/access';
import { getSession, isAdmin, json } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { KINDS, type Kind, type ServerData } from '@/lib/sync';

export const dynamic = 'force-dynamic';

/** Everything the signed-in user's workspace holds — never another workspace's rows. */
export async function GET(req: NextRequest) {
  const user = await getSession(req);
  if (!user) return json({ error: 'Sign in required.' }, 401);
  const billing = await billingFor(user);
  const gate = gateFor(user, billing);
  if (gate) return json({ error: gate === 'verify' ? 'Confirm your email first.' : 'Choose a plan to continue.', gate }, 403);
  const { query } = await db();
  const [{ rows: records }, { rows: ws }] = await Promise.all([
    query<{ kind: Kind; data: unknown }>(`select kind, data from records where workspace_id = $1`, [user.workspaceId]),
    query<{ id: string; name: string; updated_at: string }>(`select id, name, updated_at from workspaces where id = $1`, [user.workspaceId]),
  ]);
  query(`update workspaces set last_active_at = now() where id = $1`, [user.workspaceId]).catch(() => undefined);
  const collections: Partial<Record<Kind, unknown[]>> = {};
  for (const k of KINDS) collections[k] = [];
  for (const r of records) (collections[r.kind] ??= []).push(typeof r.data === 'string' ? JSON.parse(r.data) : r.data);
  const body: ServerData = {
    user: { id: user.id, email: user.email, name: user.name, role: user.role, admin: user.emailVerified && isAdmin(user.email) },
    workspace: { id: user.workspaceId, name: ws[0]?.name ?? '' },
    billing,
    collections,
    updatedAt: new Date(ws[0]?.updated_at ?? Date.now()).toISOString(),
  };
  return json(body);
}
