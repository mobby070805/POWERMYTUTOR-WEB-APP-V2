import type { NextRequest } from 'next/server';
import { json } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { requireAppRole } from '@/lib/server/appAuth';
import { ID, getRecord, instituteClosed, upsertRecord } from '@/lib/server/appOwner';
import { teacherBatches } from '@/lib/server/appTeacher';
import { loadRegion, phoneProblem, teacherLogin } from '@/lib/server/appRegion';

export const dynamic = 'force-dynamic';

interface Stu { id: string; centerId: string; classId: string; batchId: string; name: string; rollNumber: string; parentName: string; parentPhone: string; parentEmail: string; status: string; [k: string]: unknown }

/**
 * Change a student. Admin: { studentId, name, rollNumber, parentName, parentPhone, parentEmail, batchId?, status? }.
 * Teacher: only the details of students in a batch they are the (class) teacher of — never move or "left".
 * Saved the website's way. "Left" (status inactive) keeps everything and switches the parent login off.
 */
export async function POST(req: NextRequest) {
  const auth = await requireAppRole(req, ['owner', 'teacher']);
  if (!auth.user) return auth.error;
  const u = auth.user;
  const ws = u.workspaceId;
  if (u.role === 'owner' && !u.emailVerified) return json({ error: 'Confirm your email first.' }, 403);
  const closed = await instituteClosed(ws, u.role === 'owner' ? { id: u.subjectId, email: u.login, name: u.name } : undefined);
  if (closed) return closed;
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const studentId = String(b?.studentId ?? '');
  if (!ID.test(studentId)) return json({ error: 'Student not found.' }, 404);
  const str = (k: string, n: number) => (b?.[k] === undefined ? undefined : String(b[k] ?? '').trim().slice(0, n));

  const { tx } = await db();
  const out = await tx(async (q) => {
    const s = await getRecord<Stu>(q, ws, 'students', studentId);
    if (!s) return { error: 'Student not found.', status: 404 };
    const isOwner = u.role === 'owner';
    if (!isOwner) {
      const teacherId = String(u.links.teacherId ?? '');
      const own = await teacherBatches(q, ws, teacherId);
      if (!own.some((x) => x.id === s.batchId)) return { error: 'You can change only your own class’s students.', status: 403 };
      if (b?.batchId !== undefined || b?.status !== undefined) return { error: 'Only the Admin can move a student or mark them as left.', status: 403 };
    }
    const name = str('name', 100);
    const parentPhone = b?.parentPhone === undefined ? undefined : String(b.parentPhone ?? '').replace(/[^\d+]/g, '').slice(0, 16);
    if (name !== undefined && !name) return { error: 'Enter the student’s name.', status: 400 };
    const badPhone = parentPhone ? phoneProblem(ws, parentPhone) : null;
    if (badPhone) return { error: badPhone, status: 400 };
    const next: Stu = {
      ...s,
      ...(name !== undefined ? { name } : {}),
      ...(str('rollNumber', 12) !== undefined ? { rollNumber: str('rollNumber', 12)! } : {}),
      ...(str('parentName', 100) !== undefined ? { parentName: str('parentName', 100)! } : {}),
      ...(parentPhone !== undefined ? { parentPhone } : {}),
      ...(str('parentEmail', 120) !== undefined ? { parentEmail: str('parentEmail', 120)! } : {}),
    };
    // Move to another batch / section (the website moves the class with it and gives the next roll number).
    if (isOwner && b?.batchId !== undefined && String(b.batchId) !== s.batchId) {
      const batchId = String(b.batchId);
      const nb = ID.test(batchId) ? await getRecord<{ id: string; classId: string; centerId: string }>(q, ws, 'batches', batchId) : null;
      if (!nb) return { error: 'Choose a batch from the list.', status: 400 };
      const { rows } = await q<{ r: string | null }>(`select data->>'rollNumber' as r from records where workspace_id = $1 and kind = 'students' and data->>'batchId' = $2`, [ws, batchId]);
      const last = rows.reduce((m, x) => Math.max(m, Number(x.r) || 0), 0);
      next.batchId = nb.id;
      next.classId = nb.classId;
      next.centerId = nb.centerId;
      next.rollNumber = String(last + 1);
    }
    // Left / back: the record stays; the parent login follows.
    if (isOwner && (b?.status === 'inactive' || b?.status === 'active') && b.status !== s.status) {
      next.status = String(b.status);
      const on = b.status === 'active';
      const { rows: accs } = await q<{ id: string }>(
        `update app_accounts set active = $3 where workspace_id = $1 and role = 'family' and links->'studentIds' ? $2 returning id`,
        [ws, studentId, on],
      );
      if (!on) for (const a of accs) await q(`delete from app_sessions where subject_kind = 'account' and subject_id = $1`, [a.id]);
    }
    await upsertRecord(q, ws, 'students', s.id, next.centerId, next);
    return { student: next };
  });
  if ('error' in out) return json({ error: out.error }, out.status);
  return json({ ok: true, student: out.student });
}
