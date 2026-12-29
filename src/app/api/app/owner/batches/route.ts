import type { NextRequest } from 'next/server';
import { json, newId } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { daysLabel } from '@/lib/format';
import { ID, getRecord, pickCenter, requireOwner, todayIso, upsertRecord } from '@/lib/server/appOwner';
import { getAcademy, isActivity } from '@/lib/server/appActivities';

export const dynamic = 'force-dynamic';

interface ClassLevel { id: string; centerId: string; name: string; description: string; order: number }
interface Batch {
  id: string;
  centerId: string;
  classId: string;
  name: string;
  weekdays: number[];
  days: string;
  startTime: string;
  endTime: string;
  teacherId: string;
  fee: number;
  endDate?: string;
  [k: string]: unknown;
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const parse = <T,>(d: unknown) => (typeof d === 'string' ? JSON.parse(d) : d) as T;

/**
 * The owner's batches, saved the same way the website saves them (records kind 'batches'; a new
 * class / group in 'classes' when the owner types one).
 *   { action: 'save', id?, name, className, weekdays: [0-6], startTime 'HH:MM', endTime, teacherId?, fee?, activity?, centerId? }
 *   { action: 'end', id }    → classes stop from today (end date). Students, attendance and marks stay.
 *   { action: 'reopen', id }
 */
export async function POST(req: NextRequest) {
  const auth = await requireOwner(req);
  if (auth.error) return auth.error;
  const ws = auth.user.workspaceId;
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const action = String(b?.action ?? '');
  const { tx, query } = await db();

  if (action === 'end' || action === 'reopen') {
    const id = String(b?.id ?? '');
    const bt = ID.test(id) ? await getRecord<Batch>(query, ws, 'batches', id) : null;
    if (!bt) return json({ error: 'Batch not found.' }, 404);
    const endDate = action === 'end' ? todayIso(ws) : '';
    await tx((q) => upsertRecord(q, ws, 'batches', id, bt.centerId, { ...bt, endDate }));
    return json({ ok: true });
  }
  if (action !== 'save') return json({ error: 'Unknown action.' }, 400);

  const name = String(b?.name ?? '').trim().slice(0, 60);
  const className = String(b?.className ?? '').trim().slice(0, 60);
  const weekdays = Array.isArray(b?.weekdays) ? [...new Set((b.weekdays as unknown[]).map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : [];
  const startTime = String(b?.startTime ?? '');
  const endTime = String(b?.endTime ?? '');
  const teacherId = String(b?.teacherId ?? '');
  const fee = Math.max(0, Math.min(10_000_000, Math.round(Number(b?.fee) || 0)));
  if (!name) return json({ error: 'Enter the batch name, e.g. Morning or Under-12.' }, 400);
  if (!className) return json({ error: 'Choose or type the class / group.' }, 400);
  if (!weekdays.length) return json({ error: 'Pick at least one day.' }, 400);
  if (!TIME.test(startTime) || !TIME.test(endTime)) return json({ error: 'Pick the start and end time.' }, 400);
  if (endTime <= startTime) return json({ error: 'The end time must be after the start time.' }, 400);

  const academy = await getAcademy(ws);
  const activity = isActivity(b?.activity) && academy.activities.includes(b.activity) ? b.activity : null;
  const editId = b?.id ? String(b.id) : '';

  const out = await tx(async (q) => {
    const existing = editId ? (ID.test(editId) ? await getRecord<Batch>(q, ws, 'batches', editId) : null) : null;
    if (editId && !existing) return { error: 'Batch not found.', status: 404 };
    const centerId = existing?.centerId ?? (await pickCenter(q, ws, b?.centerId));
    if (!centerId) return { error: 'Set up your academy first.', status: 400 };
    if (teacherId) {
      const t = ID.test(teacherId) ? await getRecord<{ centerId: string; status?: string }>(q, ws, 'teachers', teacherId) : null;
      if (!t || t.status === 'inactive') return { error: 'Choose a teacher from the list.', status: 400 };
    }
    // Class / group: reuse one with the same name in this branch, else make it (like the website's "Add class").
    const { rows } = await q<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = 'classes' and center_id = $2`, [ws, centerId]);
    const classes = rows.map((r) => parse<ClassLevel>(r.data));
    let cls = classes.find((c) => c.name.trim().toLowerCase() === className.toLowerCase());
    if (!cls) {
      cls = { id: newId('cls'), centerId, name: className, description: '', order: classes.length + 1 };
      await upsertRecord(q, ws, 'classes', cls.id, centerId, cls);
    }
    const batch: Batch = existing
      ? { ...existing, classId: cls.id, name, weekdays, days: daysLabel(weekdays), startTime, endTime, teacherId, fee }
      : {
          id: newId('bat'),
          centerId,
          classId: cls.id,
          name,
          weekdays,
          days: daysLabel(weekdays),
          startTime,
          endTime,
          teacherId,
          subjectIds: [],
          mode: 'offline',
          room: '',
          capacity: 30,
          fee,
          startDate: '',
          notes: '',
          endDate: '',
          meetLink: '',
        };
    await upsertRecord(q, ws, 'batches', batch.id, centerId, batch);
    // Same as the website: moving a batch to another class moves its students too.
    if (existing && existing.classId !== cls.id) {
      const { rows: st } = await q<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = 'students' and data->>'batchId' = $2`, [ws, batch.id]);
      for (const r of st) {
        const s = parse<{ id: string; centerId: string }>(r.data);
        await upsertRecord(q, ws, 'students', s.id, s.centerId, { ...s, classId: cls.id });
      }
    }
    if (activity && academy.activities.length > 1) {
      await q(
        `insert into app_batch_activity (workspace_id, batch_id, activity) values ($1, $2, $3) on conflict (workspace_id, batch_id) do update set activity = excluded.activity`,
        [ws, batch.id, activity],
      );
    }
    return { batch };
  });
  if ('error' in out) return json({ error: out.error }, out.status);
  return json({ ok: true, batch: out.batch });
}

