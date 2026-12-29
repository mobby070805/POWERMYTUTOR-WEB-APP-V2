import type { NextRequest } from 'next/server';
import { json, newId } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { ID } from '@/lib/server/appOwner';
import { MAX_FILES } from '@/lib/server/appFiles';
import { requireTeacher, teacherBatches } from '@/lib/server/appTeacher';
import { familiesOf, notify } from '@/lib/server/appNotify';

export const dynamic = 'force-dynamic';

/** Class gallery: { action: 'post', batchId, caption, fileIds } (photos / short videos) · { action: 'delete', id }. Only the teacher's own classes. */
export async function POST(req: NextRequest) {
  const auth = await requireTeacher(req);
  if (auth.error) return auth.error;
  const ws = auth.user.workspaceId;
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const { query } = await db();
  const mine = await teacherBatches(query, ws, auth.teacherId);

  if (b?.action === 'post') {
    const batch = mine.find((x) => x.id === String(b.batchId ?? ''));
    if (!batch) return json({ error: 'Choose one of your classes.' }, 403);
    const caption = String(b.caption ?? '').trim().slice(0, 300);
    const fileIds = Array.isArray(b.fileIds) ? [...new Set((b.fileIds as unknown[]).map(String))] : [];
    if (!fileIds.length) return json({ error: 'Add at least one photo or video.' }, 400);
    if (fileIds.length > MAX_FILES) return json({ error: `You can share up to ${MAX_FILES} at a time.` }, 400);
    const { rows } = await query<{ id: string; mime: string }>(`select id, mime from app_files where workspace_id = $1 and uploaded_by = $2 and id = any($3)`, [ws, auth.user.subjectId, fileIds]);
    if (rows.length !== fileIds.length || rows.some((r) => !r.mime.startsWith('image/') && !r.mime.startsWith('video/'))) return json({ error: 'Only photos and videos can go in the gallery.' }, 400);
    const id = newId('gal');
    await query(`insert into app_gallery (id, workspace_id, batch_id, teacher_id, caption, file_ids) values ($1, $2, $3, $4, $5, $6::jsonb)`, [id, ws, batch.id, auth.teacherId, caption, JSON.stringify(fileIds)]);
    const videos = rows.filter((r) => r.mime.startsWith('video/')).length;
    void (async () => {
      const { rows: st } = await query<{ id: string }>(`select id from records where workspace_id = $1 and kind = 'students' and data->>'batchId' = $2 and data->>'status' = 'active'`, [ws, batch.id]);
      const what = videos && videos === rows.length ? (videos === 1 ? 'a new video' : `${videos} new videos`) : rows.length === 1 ? 'a new photo' : `${rows.length} new photos${videos ? ' and videos' : ''}`;
      await notify(ws, await familiesOf(ws, st.map((r) => r.id)), { kind: 'gallery', title: `${auth.user.name} shared ${what}`, body: caption || `From ${batch.name} class.`, url: '/f-gallery', dedupe: `gal:${id}` });
    })().catch(() => undefined);
    return json({ ok: true, id });
  }

  if (b?.action === 'delete') {
    const id = String(b.id ?? '');
    if (!ID.test(id)) return json({ error: 'Not found.' }, 404);
    await query(`delete from app_gallery where id = $1 and workspace_id = $2 and batch_id = any($3)`, [id, ws, mine.map((x) => x.id)]);
    return json({ ok: true });
  }
  return json({ error: 'Unknown action.' }, 400);
}
