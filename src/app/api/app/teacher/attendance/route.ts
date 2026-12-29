import type { NextRequest } from 'next/server';
import { json } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { DATE, ID, todayIso, upsertRecord } from '@/lib/server/appOwner';
import { type TStudent, requireTeacher, teacherBatches } from '@/lib/server/appTeacher';
import { uid } from '@/lib/format';
import { familiesOf, notify, time12 } from '@/lib/server/appNotify';
import { studentsOnLeave } from '@/lib/server/appLeave';

export const dynamic = 'force-dynamic';

/** How many past days a teacher may still mark or correct (today plus the 6 days before). */
const BACK_DAYS = 6;

/**
 * Saves one class's attendance: { batchId, date, absentIds }. Everyone on the roster not listed is
 * present, exactly like the website's attendance sessions. Only the teacher's own batches.
 */
export async function POST(req: NextRequest) {
  const auth = await requireTeacher(req);
  if (auth.error) return auth.error;
  const ws = auth.user.workspaceId;
  const b = (await req.json().catch(() => null)) as { batchId?: string; date?: string; absentIds?: unknown } | null;
  const batchId = String(b?.batchId ?? '');
  const date = String(b?.date ?? '');
  const absentIds = Array.isArray(b?.absentIds) ? (b.absentIds as unknown[]).map(String) : null;
  if (!ID.test(batchId) || !DATE.test(date) || !absentIds) return json({ error: 'Something is missing. Please try again.' }, 400);

  const today = todayIso(ws);
  const earliest = new Date(`${today}T00:00:00Z`);
  earliest.setUTCDate(earliest.getUTCDate() - BACK_DAYS);
  if (date > today) return json({ error: 'You can’t mark attendance for a future day.' }, 400);
  if (date < earliest.toISOString().slice(0, 10)) return json({ error: 'This day is too old to change. Please ask your Admin.' }, 400);

  const { tx } = await db();
  const out = await tx(async (q) => {
    const batch = (await teacherBatches(q, ws, auth.teacherId)).find((x) => x.id === batchId);
    if (!batch) return { error: 'Only the class teacher marks attendance for this class.', status: 403 };
    const { rows: st } = await q<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = 'students' and data->>'batchId' = $2`, [ws, batchId]);
    const people = st.map((r) => (typeof r.data === 'string' ? JSON.parse(r.data) : r.data) as TStudent).filter((s) => s.status === 'active' && (!s.joinedOn || s.joinedOn <= date));
    const roster = new Set(people.map((s) => s.id));
    if (absentIds.some((id) => !roster.has(id))) return { error: 'The class list changed. Pull down to refresh and try again.', status: 409 };
    const { rows: ex } = await q<{ id: string; data: unknown }>(
      `select id, data from records where workspace_id = $1 and kind = 'attendance' and data->>'batchId' = $2 and data->>'date' = $3 limit 1`,
      [ws, batchId, date],
    );
    const item = { id: ex[0]?.id ?? uid('att'), centerId: batch.centerId, batchId, date, absentIds: [...new Set(absentIds)] };
    await upsertRecord(q, ws, 'attendance', item.id, batch.centerId, item);
    const before = ex[0] ? ((typeof ex[0].data === 'string' ? JSON.parse(ex[0].data) : ex[0].data) as { absentIds?: string[] }).absentIds ?? [] : [];
    // No "absent" alert for a child on approved leave that day (the parent already knows).
    const onLeave = await studentsOnLeave(q, ws, item.absentIds, date);
    const newlyAbsent = people.filter((s) => item.absentIds.includes(s.id) && !before.includes(s.id) && !onLeave.has(s.id));
    const { rows: cl } = await q<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = 'classes' and id = $2`, [ws, batch.classId]);
    const cls = cl[0] ? ((typeof cl[0].data === 'string' ? JSON.parse(cl[0].data) : cl[0].data) as { name?: string }).name : '';
    return { item, updated: !!ex[0], newlyAbsent, label: [cls, batch.name].filter(Boolean).join(' · '), start: batch.startTime };
  });
  if ('error' in out) return json({ error: out.error }, out.status);
  // Absent alert to each newly-absent student's family (not again if the teacher just re-saves).
  for (const s of out.newlyAbsent) {
    const when = date === today ? 'today' : `on ${new Date(`${date}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })}`;
    void familiesOf(ws, [s.id])
      .then((who) => notify(ws, who, { kind: 'absent', title: `${s.name} was absent ${when}`, body: `Marked absent in ${out.label}${out.start ? ` (${time12(out.start)} class)` : ''}. Please contact the institute if this is a mistake.`, url: '/f-attendance', dedupe: `absent:${s.id}:${date}` }))
      .catch(() => undefined);
  }
  return json({ ok: true, session: out.item, updated: out.updated });
}
