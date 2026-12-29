import type { NextRequest } from 'next/server';
import { json } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { ID, getRecord, requireOwner, upsertRecord } from '@/lib/server/appOwner';

export const dynamic = 'force-dynamic';

interface Batch { id: string; centerId: string; teacherId: string; [k: string]: unknown }
const parse = <T,>(d: unknown) => (typeof d === 'string' ? JSON.parse(d) : d) as T;

/**
 * The principal assigns one section's teachers:
 *   { batchId, classTeacherId: string | '', subjects: { [subjectId]: teacherId | '' } }
 * The class teacher is the website's batch teacher (marks attendance). Subject teachers are app-only.
 */
export async function POST(req: NextRequest) {
  const auth = await requireOwner(req);
  if (auth.error) return auth.error;
  const ws = auth.user.workspaceId;
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const batchId = String(b?.batchId ?? '');
  const classTeacherId = String(b?.classTeacherId ?? '');
  const subjects = (b?.subjects && typeof b.subjects === 'object' ? b.subjects : {}) as Record<string, unknown>;
  if (!ID.test(batchId)) return json({ error: 'Section not found.' }, 404);

  const { tx } = await db();
  const out = await tx(async (q) => {
    const batch = await getRecord<Batch>(q, ws, 'batches', batchId);
    if (!batch) return { error: 'Section not found.', status: 404 };
    const { rows: tr } = await q<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = 'teachers'`, [ws]);
    const active = new Set(tr.map((r) => parse<{ id: string; status?: string }>(r.data)).filter((t) => t.status !== 'inactive').map((t) => t.id));
    const { rows: sr } = await q<{ id: string }>(`select id from records where workspace_id = $1 and kind = 'subjects' and center_id = $2`, [ws, batch.centerId]);
    const subjectIds = new Set(sr.map((r) => r.id));

    if (classTeacherId && !active.has(classTeacherId)) return { error: 'Choose a class teacher from the list.', status: 400 };
    for (const [sid, tid] of Object.entries(subjects)) {
      if (!subjectIds.has(sid)) return { error: 'A subject was removed. Pull down to refresh and try again.', status: 409 };
      if (tid && !active.has(String(tid))) return { error: 'Choose each subject’s teacher from the list.', status: 400 };
    }
    if (batch.teacherId !== classTeacherId) await upsertRecord(q, ws, 'batches', batch.id, batch.centerId, { ...batch, teacherId: classTeacherId });
    for (const [sid, tid] of Object.entries(subjects)) {
      if (tid) {
        await q(
          `insert into app_subject_teachers (workspace_id, batch_id, subject_id, teacher_id, updated_at) values ($1, $2, $3, $4, now())
           on conflict (workspace_id, batch_id, subject_id) do update set teacher_id = excluded.teacher_id, updated_at = now()`,
          [ws, batchId, sid, String(tid)],
        );
      } else {
        await q(`delete from app_subject_teachers where workspace_id = $1 and batch_id = $2 and subject_id = $3`, [ws, batchId, sid]);
      }
    }
    return { ok: true };
  });
  if ('error' in out) return json({ error: out.error }, out.status);
  return json(out);
}
