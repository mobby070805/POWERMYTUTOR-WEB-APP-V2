import type { NextRequest } from 'next/server';
import { json } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { getAppUser } from '@/lib/server/appAuth';

export const dynamic = 'force-dynamic';

const TOKEN = /^Expo(nent)?PushToken\[[\w\-]{10,200}\]$/;

/** This phone may receive pushes for the signed-in person: { token, platform } · { token, remove: true } on sign-out. */
export async function POST(req: NextRequest) {
  const user = await getAppUser(req);
  if (!user) return json({ error: 'Please sign in again.' }, 401);
  const b = (await req.json().catch(() => null)) as { token?: string; platform?: string; remove?: boolean } | null;
  const token = String(b?.token ?? '');
  if (!TOKEN.test(token)) return json({ error: 'Not a push token.' }, 400);
  const { query } = await db();
  if (b?.remove) {
    await query(`delete from app_push_tokens where token = $1 and subject_kind = $2 and subject_id = $3`, [token, user.subjectKind, user.subjectId]);
    return json({ ok: true });
  }
  await query(
    `insert into app_push_tokens (token, subject_kind, subject_id, workspace_id, platform) values ($1, $2, $3, $4, $5)
     on conflict (token, subject_kind, subject_id) do update set last_seen_at = now(), workspace_id = excluded.workspace_id`,
    [token, user.subjectKind, user.subjectId, user.workspaceId, String(b?.platform ?? '').slice(0, 20)],
  );
  return json({ ok: true });
}
