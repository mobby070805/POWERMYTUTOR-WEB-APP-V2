import type { NextRequest } from 'next/server';
import { json, newId } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { ID } from '@/lib/server/appOwner';
import { MAX_FILES } from '@/lib/server/appFiles';
import { requireTeacher, teacherBatches } from '@/lib/server/appTeacher';
import { familiesOf, notify } from '@/lib/server/appNotify';

export const dynamic = 'force-dynamic';

/**
 * A CLASS teacher's notice to the parents of their own section only.
 *   { action: 'post', batchId, title, body, fileIds }   ·   { action: 'delete', id }  (their own notices)
 */
export async function POST(req: NextRequest) {
  const auth = await requireTeacher(req);
  if (auth.error) return auth.error;
  const ws = auth.user.workspaceId;
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const { query } = await db();
  const own = await teacherBatches(query, ws, auth.teacherId);

  if (b?.action === 'delete') {
    const id = String(b.id ?? '');
    const { rows } = await query<{ batch_id: string | null }>(`select batch_id from app_notices where id = $1 and workspace_id = $2`, [id, ws]);
    if (!rows[0] || !own.some((x) => x.id === rows[0].batch_id)) return json({ error: 'Notice not found.' }, 404);
    await query(`delete from app_notices where id = $1 and workspace_id = $2`, [id, ws]);
    return json({ ok: true });
  }
  if (b?.action !== 'post') return json({ error: 'Unknown action.' }, 400);

  const batchId = String(b.batchId ?? '');
  const batch = ID.test(batchId) ? own.find((x) => x.id === batchId) : undefined;
  if (!batch) return json({ error: 'Only the class teacher can send notices to this class.' }, 403);
  const title = String(b.title ?? '').trim().slice(0, 120);
  const body = String(b.body ?? '').trim().slice(0, 2000);
  const fileIds = Array.isArray(b.fileIds) ? [...new Set((b.fileIds as unknown[]).map(String))] : [];
  if (!title) return json({ error: 'Write a short title.' }, 400);
  if (fileIds.length > MAX_FILES) return json({ error: `You can attach up to ${MAX_FILES} files.` }, 400);
  if (fileIds.length) {
    const { rows } = await query<{ id: string }>(`select id from app_files where workspace_id = $1 and uploaded_by = $2 and id = any($3)`, [ws, auth.user.subjectId, fileIds]);
    if (rows.length !== fileIds.length) return json({ error: 'An attachment is missing. Please add it again.' }, 400);
  }
  const id = newId('ntc');
  await query(
    `insert into app_notices (id, workspace_id, center_id, audience, title, body, created_by, file_ids, batch_id) values ($1, $2, $3, 'families', $4, $5, $6, $7::jsonb, $8)`,
    [id, ws, batch.centerId, title, body, auth.user.name || 'Class teacher', JSON.stringify(fileIds), batch.id],
  );
  void (async () => {
    const { rows } = await query<{ id: string }>(`select id from records where workspace_id = $1 and kind = 'students' and data->>'batchId' = $2 and data->>'status' = 'active'`, [ws, batch.id]);
    await notify(ws, await familiesOf(ws, rows.map((r) => r.id)), { kind: 'notice', title: `Notice: ${title}`, body: body.slice(0, 160) || 'Tap to read it.', url: '/f-notices', dedupe: `notice:${id}` });
  })().catch(() => undefined);
  return json({ ok: true, id });
}
