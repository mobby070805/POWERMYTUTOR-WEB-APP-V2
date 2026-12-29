import type { NextRequest } from 'next/server';
import { json } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { getAppUser } from '@/lib/server/appAuth';

export const dynamic = 'force-dynamic';

/** The signed-in person's bell list (newest 50) and how many are unread. */
export async function GET(req: NextRequest) {
  const user = await getAppUser(req);
  if (!user) return json({ error: 'Please sign in again.' }, 401);
  const { query } = await db();
  const { rows } = await query<{ id: string; kind: string; title: string; body: string; url: string; created_at: string; read_at: string | null }>(
    `select id, kind, title, body, url, created_at, read_at from app_inbox where subject_kind = $1 and subject_id = $2 and workspace_id = $3 order by created_at desc limit 50`,
    [user.subjectKind, user.subjectId, user.workspaceId],
  );
  const { rows: c } = await query<{ n: number }>(
    `select count(*)::int as n from app_inbox where subject_kind = $1 and subject_id = $2 and workspace_id = $3 and read_at is null`,
    [user.subjectKind, user.subjectId, user.workspaceId],
  );
  return json({
    unread: Number(c[0]?.n ?? 0),
    items: rows.map((r) => ({ id: r.id, kind: r.kind, title: r.title, body: r.body, url: r.url, at: new Date(r.created_at).toISOString(), read: !!r.read_at })),
  });
}

/** { action: 'read', id } marks one as read · { action: 'read-all' } marks all. */
export async function POST(req: NextRequest) {
  const user = await getAppUser(req);
  if (!user) return json({ error: 'Please sign in again.' }, 401);
  const b = (await req.json().catch(() => null)) as { action?: string; id?: string } | null;
  const { query } = await db();
  if (b?.action === 'read-all') {
    await query(`update app_inbox set read_at = now() where subject_kind = $1 and subject_id = $2 and read_at is null`, [user.subjectKind, user.subjectId]);
  } else if (b?.action === 'read' && b.id) {
    await query(`update app_inbox set read_at = now() where id = $1 and subject_kind = $2 and subject_id = $3 and read_at is null`, [b.id, user.subjectKind, user.subjectId]);
  } else return json({ error: 'Unknown action.' }, 400);
  return json({ ok: true });
}
