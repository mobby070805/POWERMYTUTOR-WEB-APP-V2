import type { NextRequest } from 'next/server';
import { json, newId } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { requireAppRole } from '@/lib/server/appAuth';

export const dynamic = 'force-dynamic';

/**
 * Owner: "Delete my account". Only RECORDS the request — nothing is deleted automatically.
 * The Power My Tutor team handles it by hand. GET → the open request, if any.
 */
export async function GET(req: NextRequest) {
  const auth = await requireAppRole(req, ['owner']);
  if (!auth.user) return auth.error;
  const { rows } = await (await db()).query<{ created_at: string }>(
    `select created_at from app_delete_requests where user_id = $1 and status = 'open' order by created_at desc limit 1`,
    [auth.user.subjectId],
  );
  return json({ request: rows[0] ? { at: new Date(rows[0].created_at).toISOString() } : null });
}

export async function POST(req: NextRequest) {
  const auth = await requireAppRole(req, ['owner']);
  if (!auth.user) return auth.error;
  const u = auth.user;
  const body = ((await req.json().catch(() => null)) ?? {}) as { reason?: string };
  const { query } = await db();
  const { rows } = await query(`select 1 from app_delete_requests where user_id = $1 and status = 'open'`, [u.subjectId]);
  if (!rows.length) {
    await query(`insert into app_delete_requests (id, workspace_id, user_id, email, reason) values ($1, $2, $3, $4, $5)`, [
      newId('del'),
      u.workspaceId,
      u.subjectId,
      u.login,
      String(body.reason ?? '').trim().slice(0, 500),
    ]);
  }
  return json({ ok: true });
}
