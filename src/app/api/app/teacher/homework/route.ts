import type { NextRequest } from 'next/server';
import { json, newId } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { DATE, ID } from '@/lib/server/appOwner';
import { MAX_FILES } from '@/lib/server/appFiles';
import { type TStudent, requireTeacher, teachingBatches } from '@/lib/server/appTeacher';
import { familiesOf, notify } from '@/lib/server/appNotify';

export const dynamic = 'force-dynamic';

const parse = <T,>(d: unknown) => (typeof d === 'string' ? JSON.parse(d) : d) as T;

/**
 * Homework for the teacher's own classes:
 *   { action: 'create', batchId, subjectId?, title, body, dueOn, fileIds }   (a subject teacher's homework is for their subject)
 *   { action: 'update', id, title, body, dueOn, fileIds }
 *   { action: 'delete', id }
 *   { action: 'done', id, doneIds }   → who completed it
 */
export async function POST(req: NextRequest) {
  const auth = await requireTeacher(req);
  if (auth.error) return auth.error;
  const ws = auth.user.workspaceId;
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const action = String(b?.action ?? '');
  const { tx } = await db();

  const out = await tx(async (q) => {
    const { batches: mine, roles } = await teachingBatches(q, ws, auth.teacherId);
    const fields = async () => {
      const title = String(b?.title ?? '').trim().slice(0, 140);
      const body = String(b?.body ?? '').trim().slice(0, 4000);
      const dueOn = String(b?.dueOn ?? '');
      const fileIds = Array.isArray(b?.fileIds) ? [...new Set((b.fileIds as unknown[]).map(String))] : [];
      if (!title) return { error: 'Write what the homework is.' };
      if (!DATE.test(dueOn)) return { error: 'Choose a due date.' };
      if (fileIds.length > MAX_FILES) return { error: `You can attach up to ${MAX_FILES} files.` };
      if (fileIds.length) {
        // Only files this teacher uploaded to this institute.
        const { rows } = await q<{ id: string }>(`select id from app_files where workspace_id = $1 and uploaded_by = $2 and id = any($3)`, [ws, auth.user.subjectId, fileIds]);
        if (rows.length !== fileIds.length) return { error: 'An attachment is missing. Please add it again.' };
      }
      return { title, body, dueOn, fileIds };
    };

    if (action === 'create') {
      const batch = mine.find((x) => x.id === String(b?.batchId ?? ''));
      if (!batch) return { error: 'Choose one of your classes.', status: 403 };
      const f = await fields();
      if ('error' in f) return { error: f.error, status: 400 };
      // Subject: a subject teacher's own subject (their only one when not given); a class teacher may pick any or none.
      const role = roles[batch.id];
      let subjectId = String(b?.subjectId ?? '');
      if (!role.classTeacher) {
        if (!subjectId && role.subjectIds.length === 1) subjectId = role.subjectIds[0];
        if (!role.subjectIds.includes(subjectId)) return { error: 'Choose the subject you teach in this class.', status: 400 };
      } else if (subjectId && !ID.test(subjectId)) subjectId = '';
      const id = newId('hw');
      await q(
        `insert into app_homework (id, workspace_id, center_id, batch_id, teacher_id, title, body, due_on, file_ids, subject_id) values ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10)`,
        [id, ws, batch.centerId, batch.id, auth.teacherId, f.title, f.body, f.dueOn, JSON.stringify(f.fileIds), subjectId],
      );
      return { id, created: { batchId: batch.id, title: f.title, dueOn: f.dueOn } };
    }

    const id = String(b?.id ?? '');
    if (!ID.test(id)) return { error: 'Homework not found.', status: 404 };
    const { rows } = await q<{ batch_id: string; teacher_id: string }>(`select batch_id, teacher_id from app_homework where id = $1 and workspace_id = $2`, [id, ws]);
    const hw = rows[0];
    if (!hw) return { error: 'Homework not found.', status: 404 };
    if (!mine.some((x) => x.id === hw.batch_id)) return { error: 'This homework isn’t for your class.', status: 403 };
    // A subject teacher changes only their own homework; the class teacher can manage the section's.
    if (hw.teacher_id !== auth.teacherId && !roles[hw.batch_id]?.classTeacher) return { error: 'Only the teacher who gave this homework can change it.', status: 403 };

    if (action === 'update') {
      const f = await fields();
      if ('error' in f) return { error: f.error, status: 400 };
      await q(`update app_homework set title = $2, body = $3, due_on = $4, file_ids = $5::jsonb, updated_at = now() where id = $1`, [id, f.title, f.body, f.dueOn, JSON.stringify(f.fileIds)]);
      return { id };
    }
    if (action === 'delete') {
      await q(`delete from app_homework where id = $1`, [id]);
      return { id };
    }
    if (action === 'done') {
      const doneIds = Array.isArray(b?.doneIds) ? [...new Set((b.doneIds as unknown[]).map(String))] : null;
      if (!doneIds) return { error: 'Something is missing. Please try again.', status: 400 };
      const { rows: st } = await q<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = 'students' and data->>'batchId' = $2`, [ws, hw.batch_id]);
      const roster = new Set(st.map((r) => parse<TStudent>(r.data)).filter((s) => s.status === 'active').map((s) => s.id));
      if (doneIds.some((x) => !roster.has(x))) return { error: 'The class list changed. Pull down to refresh and try again.', status: 409 };
      await q(`update app_homework set done_ids = $2::jsonb, updated_at = now() where id = $1`, [id, JSON.stringify(doneIds)]);
      return { id };
    }
    return { error: 'Unknown action.', status: 400 };
  });
  if ('error' in out) return json({ error: out.error }, out.status ?? 400);
  if ('created' in out && out.created) {
    // New homework → every family in that class.
    const c = out.created;
    const due = new Date(`${c.dueOn}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
    void (async () => {
      const { query } = await db();
      const { rows } = await query<{ id: string }>(`select id from records where workspace_id = $1 and kind = 'students' and data->>'batchId' = $2 and data->>'status' = 'active'`, [ws, c.batchId]);
      await notify(ws, await familiesOf(ws, rows.map((r) => r.id)), { kind: 'homework', title: `New homework: ${c.title}`, body: `Due ${due}. Tap to see the details.`, url: `/fhw/${out.id}`, dedupe: `hw:${out.id}` });
    })().catch(() => undefined);
  }
  return json({ ok: true, id: out.id });
}
