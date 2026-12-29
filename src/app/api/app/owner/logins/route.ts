import type { NextRequest } from 'next/server';
import { hashPassword, json, newId } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { ID, getRecord, randomPassword, requireOwner } from '@/lib/server/appOwner';
import { loadRegion, phoneProblem, teacherLogin } from '@/lib/server/appRegion';

export const dynamic = 'force-dynamic';

/**
 * App logins for the owner's teachers and families (stored only in app_accounts).
 *   { action: 'create', role: 'teacher', teacherId, login (mobile), password }
 *   { action: 'create', role: 'family', studentId, password }   → login = the student's ID (e.g. STU-1024)
 *   { action: 'reset', accountId, password } · { action: 'active', accountId, active }
 *   { action: 'bulk-family', centerId? }   → logins for active students who have none (up to 40 per call),
 *       each with its own random password, returned ONCE so the Admin can share it.
 */
export async function POST(req: NextRequest) {
  const auth = await requireOwner(req);
  if (auth.error) return auth.error;
  const ws = auth.user.workspaceId;
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const action = String(b?.action ?? '');
  const password = String(b?.password ?? '');
  const { query } = await db();
  const pwError = password.length < 6 ? 'Password must be at least 6 characters.' : password.length > 100 ? 'Password is too long.' : '';

  if (action === 'bulk-family') {
    const centerId = b?.centerId ? String(b.centerId) : '';
    const { rows: st } = await query<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = 'students'`, [ws]);
    const { rows: have } = await query<{ login: string }>(`select login from app_accounts where workspace_id = $1 and role = 'family'`, [ws]);
    const taken = new Set(have.map((h) => h.login));
    const missing = st
      .map((r) => (typeof r.data === 'string' ? JSON.parse(r.data) : r.data) as { id: string; name: string; code: string; centerId: string; status: string; parentPhone?: string; parentName?: string })
      .filter((s) => s.status === 'active' && s.code && !taken.has(s.code) && (!centerId || s.centerId === centerId))
      .sort((x, y) => x.name.localeCompare(y.name));
    const batch = missing.slice(0, 40); // small batches: each call stays well under the app's 15 s limit
    const created = await Promise.all(
      batch.map(async (s) => {
        const pw = randomPassword();
        const ok = await query(
          `insert into app_accounts (id, workspace_id, role, login, display_name, password_hash, links) values ($1, $2, 'family', $3, $4, $5, $6) on conflict do nothing returning id`,
          [newId('acc'), ws, s.code, s.name, await hashPassword(pw), JSON.stringify({ studentIds: [s.id] })],
        );
        return ok.rows.length ? { studentId: s.id, name: s.name, login: s.code, password: pw, parentName: s.parentName ?? '', parentPhone: s.parentPhone ?? '' } : null;
      }),
    );
    return json({ ok: true, created: created.filter(Boolean), remaining: missing.length - batch.length });
  }

  if (action === 'create') {
    if (pwError) return json({ error: pwError }, 400);
    const role = String(b?.role ?? '');
    let login = '';
    let name = '';
    let links: Record<string, unknown> = {};
    if (role === 'teacher') {
      const teacherId = String(b?.teacherId ?? '');
      const t = ID.test(teacherId) ? await getRecord<{ id: string; name: string }>(query, ws, 'teachers', teacherId) : null;
      if (!t) return json({ error: 'Teacher not found.' }, 404);
      login = teacherLogin(ws, String(b?.login ?? ''));
      const bad = phoneProblem(ws, login);
      if (bad) return json({ error: bad }, 400);
      name = t.name;
      links = { teacherId };
    } else if (role === 'family') {
      const studentId = String(b?.studentId ?? '');
      const s = ID.test(studentId) ? await getRecord<{ id: string; name: string; code: string }>(query, ws, 'students', studentId) : null;
      if (!s) return json({ error: 'Student not found.' }, 404);
      login = s.code;
      name = s.name;
      links = { studentIds: [studentId] };
    } else {
      return json({ error: 'Unknown login type.' }, 400);
    }
    const { rows: dup } = await query(`select 1 from app_accounts where workspace_id = $1 and role = $2 and login = $3`, [ws, role, login]);
    if (dup.length) return json({ error: role === 'teacher' ? 'Another teacher already uses this mobile number.' : 'This student already has a login. Reset its password instead.' }, 409);
    const id = newId('acc');
    await query(`insert into app_accounts (id, workspace_id, role, login, display_name, password_hash, links) values ($1, $2, $3, $4, $5, $6, $7)`, [
      id, ws, role, login, name, await hashPassword(password), JSON.stringify(links),
    ]);
    return json({ ok: true, id, login });
  }

  const accountId = String(b?.accountId ?? '');
  const { rows } = await query<{ id: string }>(`select id from app_accounts where id = $1 and workspace_id = $2`, [accountId, ws]);
  if (!rows[0]) return json({ error: 'Login not found.' }, 404);

  if (action === 'reset') {
    // { random: true } → the server picks a new random password and returns it once, for sharing.
    const newPw = b?.random === true ? randomPassword() : password;
    if (b?.random !== true && pwError) return json({ error: pwError }, 400);
    await query(`update app_accounts set password_hash = $2 where id = $1`, [accountId, await hashPassword(newPw)]);
    if (b?.random === true) {
      await query(`delete from app_sessions where subject_kind = 'account' and subject_id = $1`, [accountId]);
      return json({ ok: true, password: newPw });
    }
    // Signs that person out everywhere, so the old password stops working at once.
    await query(`delete from app_sessions where subject_kind = 'account' and subject_id = $1`, [accountId]);
    return json({ ok: true });
  }
  if (action === 'active') {
    const active = Boolean(b?.active);
    await query(`update app_accounts set active = $2 where id = $1`, [accountId, active]);
    if (!active) await query(`delete from app_sessions where subject_kind = 'account' and subject_id = $1`, [accountId]);
    return json({ ok: true });
  }
  return json({ error: 'Unknown action.' }, 400);
}
