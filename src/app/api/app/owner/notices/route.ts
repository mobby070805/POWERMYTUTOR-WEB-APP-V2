import type { NextRequest } from 'next/server';
import { json, newId } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { ID, getRecord, requireOwner } from '@/lib/server/appOwner';
import { MAX_FILES, fileInfos } from '@/lib/server/appFiles';
import { notify, teachersOf } from '@/lib/server/appNotify';

export const dynamic = 'force-dynamic';

const arr = (v: unknown) => ((typeof v === 'string' ? JSON.parse(v) : v) as string[] | null) ?? [];

/** The Admin's announcements (newest first), with their attachments. */
export async function GET(req: NextRequest) {
  const auth = await requireOwner(req);
  if (auth.error) return auth.error;
  const ws = auth.user.workspaceId;
  const { query } = await db();
  const { rows } = await query<{ id: string; center_id: string | null; audience: string; title: string; body: string; file_ids: unknown; created_at: string }>(
    `select id, center_id, audience, title, body, file_ids, created_at from app_notices where workspace_id = $1 order by created_at desc limit 100`,
    [ws],
  );
  const files = await fileInfos(query, ws, rows.flatMap((n) => arr(n.file_ids)));
  return json({
    notices: rows.map((n) => ({
      id: n.id, centerId: n.center_id, audience: n.audience, title: n.title, body: n.body,
      files: arr(n.file_ids).map((id) => files.get(id)).filter(Boolean), at: new Date(n.created_at).toISOString(),
    })),
  });
}

/** { action: 'post', title, body, centerId?, audience: 'teachers' | 'families' | 'all', fileIds? } · { action: 'delete', id }. */
export async function POST(req: NextRequest) {
  const auth = await requireOwner(req);
  if (auth.error) return auth.error;
  const ws = auth.user.workspaceId;
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const { query } = await db();
  if (b?.action === 'delete') {
    await query(`delete from app_notices where id = $1 and workspace_id = $2`, [String(b.id ?? ''), ws]);
    return json({ ok: true });
  }
  if (b?.action !== 'post') return json({ error: 'Unknown action.' }, 400);
  const title = String(b.title ?? '').trim().slice(0, 120);
  const body = String(b.body ?? '').trim().slice(0, 2000);
  if (!title) return json({ error: 'Write a short title.' }, 400);
  const audience = ['teachers', 'families', 'all'].includes(String(b.audience)) ? String(b.audience) : 'teachers';
  const centerId = b.centerId ? String(b.centerId) : null;
  if (centerId && (!ID.test(centerId) || !(await getRecord(query, ws, 'centers', centerId)))) return json({ error: 'Branch not found.' }, 404);
  const fileIds = Array.isArray(b.fileIds) ? [...new Set((b.fileIds as unknown[]).map(String))] : [];
  if (fileIds.length > MAX_FILES) return json({ error: `You can attach up to ${MAX_FILES} files.` }, 400);
  if (fileIds.length) {
    // Only files this Admin uploaded to this institute.
    const { rows } = await query<{ id: string }>(`select id from app_files where workspace_id = $1 and uploaded_by = $2 and id = any($3)`, [ws, auth.user.subjectId, fileIds]);
    if (rows.length !== fileIds.length) return json({ error: 'An attachment is missing. Please add it again.' }, 400);
  }
  const id = newId('ntc');
  await query(`insert into app_notices (id, workspace_id, center_id, audience, title, body, created_by, file_ids) values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`, [
    id, ws, centerId, audience, title, body, auth.user.name || 'Admin', JSON.stringify(fileIds),
  ]);
  // Teachers get a notification for notices meant for them (parents see notices in their app).
  if (audience !== 'families') {
    void teachersOf(ws, centerId)
      .then((who) => notify(ws, who, { kind: 'notice', title: `Notice: ${title}`, body: body.slice(0, 160) || 'Tap to read it.', url: '/updates', dedupe: `notice:${id}` }))
      .catch(() => undefined);
  }
  return json({ ok: true, id });
}
