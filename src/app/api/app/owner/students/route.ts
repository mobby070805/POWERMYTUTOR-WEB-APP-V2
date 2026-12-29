import type { NextRequest } from 'next/server';
import { json, newId } from '@/lib/server/auth';
import { billingFor } from '@/lib/server/access';
import { db } from '@/lib/server/db';
import { ID, getRecord, requireOwner, todayIso, upsertRecord } from '@/lib/server/appOwner';
import { loadRegion, phoneProblem, teacherLogin } from '@/lib/server/appRegion';

export const dynamic = 'force-dynamic';

interface Batch { id: string; centerId: string; classId: string }

/**
 * Adds a student: { name, batchId, parentName, parentPhone, parentEmail?, rollNumber? }.
 * Same shape the website saves; respects the plan's active-student limit.
 */
export async function POST(req: NextRequest) {
  const auth = await requireOwner(req);
  if (auth.error) return auth.error;
  const { user } = auth;
  const ws = user.workspaceId;
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const name = String(b?.name ?? '').trim().slice(0, 100);
  const batchId = String(b?.batchId ?? '');
  const parentName = String(b?.parentName ?? '').trim().slice(0, 100);
  const parentPhone = String(b?.parentPhone ?? '').replace(/[^\d+]/g, '').slice(0, 16);
  const parentEmail = String(b?.parentEmail ?? '').trim().slice(0, 120);
  if (!name) return json({ error: 'Enter the student’s name.' }, 400);
  if (!ID.test(batchId)) return json({ error: 'Choose a batch.' }, 400);
  const badPhone = parentPhone ? phoneProblem(ws, parentPhone) : null;
  if (badPhone) return json({ error: badPhone }, 400);

  const billing = await billingFor({ id: user.subjectId, email: user.login, name: user.name, role: 'owner', workspaceId: ws, emailVerified: true });
  const { tx } = await db();
  const out = await tx(async (q) => {
    const batch = await getRecord<Batch>(q, ws, 'batches', batchId);
    if (!batch) return { error: 'Batch not found.', status: 404 };
    const { rows } = await q<{ active: number; codes: string[] | null; rolls: string[] | null }>(
      `select count(*) filter (where data->>'status' = 'active')::int as active,
              array_agg(data->>'code') as codes,
              array_agg(data->>'rollNumber') filter (where data->>'batchId' = $2) as rolls
         from records where workspace_id = $1 and kind = 'students'`,
      [ws, batchId],
    );
    const limit = billing.limits.students;
    if (limit != null && rows[0].active >= limit) return { error: `Your plan allows ${limit} active students. Upgrade on app.powermytutor.com to add more.`, status: 402 };
    // Next student code (STU-1001, STU-1002, …) and next roll number in this batch.
    const nums = (rows[0].codes ?? []).map((c) => Number(/(\d+)$/.exec(c ?? '')?.[1] ?? 0));
    const code = `STU-${Math.max(1000, ...nums) + 1}`;
    const rollNums = (rows[0].rolls ?? []).map((r) => Number(r) || 0);
    const rollNumber = String(b?.rollNumber ?? '').trim().slice(0, 12) || String(Math.max(0, ...rollNums) + 1);
    const student = {
      id: newId('stu'),
      centerId: batch.centerId,
      code,
      name,
      classId: batch.classId,
      batchId,
      rollNumber,
      parentName,
      parentPhone,
      parentEmail,
      status: 'active',
      joinedOn: todayIso(ws),
    };
    await upsertRecord(q, ws, 'students', student.id, batch.centerId, student);
    return { student };
  });
  if ('error' in out) return json({ error: out.error }, out.status);
  return json({ ok: true, student: out.student });
}
