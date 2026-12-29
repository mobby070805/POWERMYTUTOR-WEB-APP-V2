import type { NextRequest } from 'next/server';
import { hashPassword, json, newId } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { ID, ensureInstituteCode, getRecord, pickCenter, randomPassword, requireOwner, upsertRecord } from '@/lib/server/appOwner';
import { instituteName } from '@/lib/server/appAuth';
import { loadRegion, phoneProblem, teacherLogin } from '@/lib/server/appRegion';

export const dynamic = 'force-dynamic';

interface Teacher {
  id: string;
  centerId: string;
  name: string;
  designation: string;
  email: string;
  phone: string;
  subjectIds: string[];
  access?: unknown;
  /** App only: 'inactive' when the owner switched the teacher off. The website ignores it. */
  status?: 'active' | 'inactive';
}
interface Batch { id: string; teacherId: string; centerId: string }

/**
 * The owner's teachers, saved the same way the website saves them (records kind 'teachers').
 *   { action: 'create', name, phone, designation?, centerId?, createLogin? }
 *       → { teacher, login?: { code, login, password } } (password shown ONCE, to share)
 *   { action: 'update', id, name, phone, designation? }
 *   { action: 'off', id }  → switched off: app login off, taken off their batches. Nothing is deleted.
 *   { action: 'on', id }   → back on (their app login too).
 */
export async function POST(req: NextRequest) {
  const auth = await requireOwner(req);
  if (auth.error) return auth.error;
  const ws = auth.user.workspaceId;
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const action = String(b?.action ?? '');
  const name = String(b?.name ?? '').trim().slice(0, 100);
  const phone = teacherLogin(ws, String(b?.phone ?? ''));
  const designation = String(b?.designation ?? '').trim().slice(0, 80);
  const { tx } = await db();

  if (action === 'create' || action === 'update') {
    if (!name) return json({ error: 'Enter the teacher’s name.' }, 400);
    const bad = phoneProblem(ws, phone);
    if (bad) return json({ error: bad }, 400);
  }

  if (action === 'create') {
    const createLogin = b?.createLogin === true;
    const out = await tx(async (q) => {
      const centerId = await pickCenter(q, ws, b?.centerId);
      if (!centerId) return { error: 'Set up your academy first.', status: 400 };
      if (createLogin) {
        const { rows } = await q(`select 1 from app_accounts where workspace_id = $1 and role = 'teacher' and login = $2`, [ws, phone]);
        if (rows.length) return { error: 'Another teacher already uses this mobile number.', status: 409 };
      }
      const teacher: Teacher = { id: newId('tch'), centerId, name, designation, email: '', phone, subjectIds: [], status: 'active' };
      await upsertRecord(q, ws, 'teachers', teacher.id, centerId, teacher);
      let password = '';
      if (createLogin) {
        password = randomPassword();
        await q(`insert into app_accounts (id, workspace_id, role, login, display_name, password_hash, links) values ($1, $2, 'teacher', $3, $4, $5, $6)`, [
          newId('acc'), ws, phone, name, await hashPassword(password), JSON.stringify({ teacherId: teacher.id }),
        ]);
      }
      return { teacher, password };
    });
    if ('error' in out) return json({ error: out.error }, out.status);
    const login = out.password ? { code: await ensureInstituteCode(ws, await instituteName(ws)), login: phone, password: out.password } : null;
    return json({ ok: true, teacher: out.teacher, login });
  }

  const id = String(b?.id ?? '');
  if (!ID.test(id)) return json({ error: 'Teacher not found.' }, 404);
  const out = await tx(async (q) => {
    const t = await getRecord<Teacher>(q, ws, 'teachers', id);
    if (!t) return { error: 'Teacher not found.', status: 404 };
    if (action === 'update') {
      await upsertRecord(q, ws, 'teachers', id, t.centerId, { ...t, name, phone, designation });
      // Their app login keeps working with the new mobile number, unless another teacher has it.
      const { rows } = await q<{ id: string }>(`select id from app_accounts where workspace_id = $1 and role = 'teacher' and links->>'teacherId' = $2`, [ws, id]);
      if (rows[0]) {
        const { rows: clash } = await q(`select 1 from app_accounts where workspace_id = $1 and role = 'teacher' and login = $2 and id <> $3`, [ws, phone, rows[0].id]);
        if (clash.length) return { error: 'Another teacher’s app login already uses this mobile number.', status: 409 };
        await q(`update app_accounts set login = $2, display_name = $3 where id = $1`, [rows[0].id, phone, name]);
      }
      return { ok: true };
    }
    if (action === 'off' || action === 'on') {
      const on = action === 'on';
      await upsertRecord(q, ws, 'teachers', id, t.centerId, { ...t, status: on ? 'active' : 'inactive' });
      const { rows: accs } = await q<{ id: string }>(`update app_accounts set active = $3 where workspace_id = $1 and role = 'teacher' and links->>'teacherId' = $2 returning id`, [ws, id, on]);
      if (!on) {
        for (const a of accs) await q(`delete from app_sessions where subject_kind = 'account' and subject_id = $1`, [a.id]);
        // Schools: they stop teaching their subjects too (the subjects show "Not assigned").
        await q(`delete from app_subject_teachers where workspace_id = $1 and teacher_id = $2`, [ws, id]);
        // Same as the website: their batches stay, with no teacher, until the owner picks a new one.
        const { rows } = await q<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = 'batches' and data->>'teacherId' = $2`, [ws, id]);
        for (const r of rows) {
          const bt = (typeof r.data === 'string' ? JSON.parse(r.data) : r.data) as Batch;
          await upsertRecord(q, ws, 'batches', bt.id, bt.centerId, { ...bt, teacherId: '' });
        }
      }
      return { ok: true };
    }
    return { error: 'Unknown action.', status: 400 };
  });
  if ('error' in out) return json({ error: out.error }, out.status);
  return json(out);
}
