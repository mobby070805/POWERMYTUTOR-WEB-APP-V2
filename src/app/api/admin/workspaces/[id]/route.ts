import type { NextRequest } from 'next/server';
import { getSession, isAdmin, json, sameOrigin } from '@/lib/server/auth';
import { db } from '@/lib/server/db';

export const dynamic = 'force-dynamic';

/** Downloads one customer's complete data as JSON (support, audits, or handing it back to them). Admins only. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSession(req);
  if (!user) return json({ error: 'Sign in required.' }, 401);
  if (!user.emailVerified || !isAdmin(user.email)) return json({ error: 'Not allowed.' }, 403);
  const { id } = await params;
  const { query } = await db();
  const { rows: ws } = await query(`select id, name, created_at from workspaces where id = $1`, [id]);
  if (!ws.length) return json({ error: 'Not found.' }, 404);
  const { rows } = await query<{ kind: string; data: unknown }>(`select kind, data from records where workspace_id = $1 order by kind, id`, [id]);
  const collections: Record<string, unknown[]> = {};
  for (const r of rows) (collections[r.kind] ??= []).push(typeof r.data === 'string' ? JSON.parse(r.data) : r.data);
  return new Response(JSON.stringify({ workspace: ws[0], exportedAt: new Date().toISOString(), collections }, null, 2), {
    headers: {
      'Content-Type': 'application/json',
      'Content-Disposition': `attachment; filename="workspace-${id}.json"`,
      'Cache-Control': 'no-store',
    },
  });
}

/**
 * Permanently deletes one customer: their workspace, users, sessions and every record (cascades).
 * For test accounts and data-deletion requests. Admins only; your own workspace can't be deleted here.
 */
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return json({ error: 'Bad origin.' }, 403);
  const user = await getSession(req);
  if (!user) return json({ error: 'Sign in required.' }, 401);
  if (!user.emailVerified || !isAdmin(user.email)) return json({ error: 'Not allowed.' }, 403);
  const { id } = await params;
  if (id === user.workspaceId) return json({ error: 'You can’t delete your own workspace from here.' }, 400);
  const { rowCount } = (await (await db()).query(`delete from workspaces where id = $1`, [id])) as unknown as { rowCount?: number };
  return json({ ok: true, deleted: rowCount ?? 0 });
}
