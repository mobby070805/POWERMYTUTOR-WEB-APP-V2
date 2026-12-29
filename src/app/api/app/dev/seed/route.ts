import type { NextRequest } from 'next/server';
import { hashPassword, json, newId } from '@/lib/server/auth';
import { db } from '@/lib/server/db';

export const dynamic = 'force-dynamic';

/**
 * LOCAL DEMO DATA for building the mobile app. Refuses to run unless ALL of these are true:
 *   - not production, - no DATABASE_URL (so only the PGlite test database on this PC), - APP_DEV_SEED=true.
 * It copies the sample institute already in the test database into three fake institutes, and adds
 * a local Super Admin login and app logins (institute codes, teacher and parent/student accounts).
 * Safe to run again: anything that already exists is left as it is.
 */
export async function POST(req: NextRequest) {
  if (process.env.NODE_ENV === 'production' || process.env.DATABASE_URL || process.env.APP_DEV_SEED !== 'true') {
    return json({ error: 'Not found.' }, 404);
  }
  const host = (req.headers.get('host') ?? '').split(':')[0];
  if (!['localhost', '127.0.0.1'].includes(host)) return json({ error: 'Run this from the PC itself.' }, 403);

  const { query } = await db();
  const out: Record<string, unknown> = {};

  // Source: the workspace with the most records (the sample "Sunrise Maths Academy").
  const { rows: src } = await query<{ workspace_id: string }>(
    `select r.workspace_id from records r
      where not exists (select 1 from users u where u.workspace_id = r.workspace_id and u.email like '%@demo.test')
      group by r.workspace_id order by count(*) desc limit 1`,
  );
  const source = src[0]?.workspace_id;
  if (!source) return json({ error: 'The test database has no sample institute to copy.' }, 400);

  // (The Super Admin stays on the website only, so no Super Admin login is made for the app.)

  // Test-mode fee reminders are cleared, so the "Remind all unpaid" button can be tried again.
  await query(`delete from app_reminder_log where status = 'test'`);

  // 1. Three fake institutes copied from the sample, each in a different billing state.
  const fakes = [
    { name: 'Sunrise Academy', owner: 'owner1@demo.test', plan: 'growth', interval: 'month', status: 'active', periodDays: 5, ageDays: 40 },
    { name: 'Shree Classes', owner: 'owner2@demo.test', plan: 'starter', interval: 'year', status: 'past_due', periodDays: -2, ageDays: 400 },
    { name: 'Bright Minds Tuition', owner: 'owner3@demo.test', plan: null, interval: null, status: 'none', periodDays: null, ageDays: 3 },
  ];
  const ownerPassword = 'Demo@12345';
  const institutes: { name: string; workspaceId: string; code: string }[] = [];
  for (const [i, f] of fakes.entries()) {
    const { rows: exists } = await query<{ workspace_id: string }>(`select workspace_id from users where email = $1`, [f.owner]);
    let ws = exists[0]?.workspace_id;
    if (!ws) {
      ws = newId('ws');
      const created = new Date(Date.now() - f.ageDays * 86400_000).toISOString();
      const periodEnd = f.periodDays === null ? null : new Date(Date.now() + f.periodDays * 86400_000).toISOString();
      await query(
        `insert into workspaces (id, name, created_at, last_active_at, plan, billing_interval, sub_status, current_period_end) values ($1, $2, $3, now() - make_interval(hours => $4), $5, $6, $7, $8)`,
        [ws, f.name, created, i * 30, f.plan, f.interval, f.status, periodEnd],
      );
      await query(`insert into users (id, workspace_id, email, name, password_hash, role, email_verified_at) values ($1, $2, $3, $4, $5, 'owner', now())`, [
        newId('usr'), ws, f.owner, `${f.name} Owner`, await hashPassword(ownerPassword),
      ]);
      await query(
        `insert into records (workspace_id, kind, id, center_id, data, updated_at)
         select $1, kind, id, center_id,
                case when kind = 'centers' then jsonb_set(data, '{name}', to_jsonb($2::text)) else data end,
                case when kind = 'attendance' then now() else updated_at end
           from records where workspace_id = $3`,
        [ws, f.name, source],
      );
    }
    // Each branch gets its own name ("Sunrise Academy · Main", "… · Branch 2"), also fixing older copies
    // where every branch had been given the same name.
    await query(
      `update records r set data = jsonb_set(r.data, '{name}', to_jsonb(case when n.rn = 1 then $2 || ' · Main' else $2 || ' · Branch ' || n.rn end))
         from (select id, row_number() over (order by id) as rn from records where workspace_id = $1 and kind = 'centers') n
        where r.workspace_id = $1 and r.kind = 'centers' and r.id = n.id`,
      [ws, f.name],
    );
    institutes.push({ name: f.name, workspaceId: ws, code: `DEMO${i + 1}` });
  }
  institutes.unshift({ name: '(sample) Sunrise Maths Academy', workspaceId: source, code: 'MATHS1' });

  // 2. Institute codes plus one teacher and one parent/student login per institute.
  const teacherPassword = 'Teach@123';
  const familyPassword = 'Family@123';
  const logins: Record<string, unknown>[] = [];
  for (const inst of institutes) {
    await query(`insert into app_institute_codes (workspace_id, code) values ($1, $2) on conflict do nothing`, [inst.workspaceId, inst.code]);
    const { rows: codeRow } = await query<{ code: string }>(`select code from app_institute_codes where workspace_id = $1`, [inst.workspaceId]);
    const code = codeRow[0]?.code ?? inst.code;
    const { rows: t } = await query<{ id: string; name: string }>(`select id, data->>'name' as name from records where workspace_id = $1 and kind = 'teachers' order by id limit 1`, [inst.workspaceId]);
    const { rows: s } = await query<{ id: string; name: string; code: string }>(
      `select id, data->>'name' as name, data->>'code' as code from records where workspace_id = $1 and kind = 'students' and data->>'status' = 'active' order by data->>'name' limit 1`,
      [inst.workspaceId],
    );
    if (t[0]) {
      await query(
        `insert into app_accounts (id, workspace_id, role, login, display_name, password_hash, links) values ($1, $2, 'teacher', '9000000001', $3, $4, $5) on conflict do nothing`,
        [newId('acc'), inst.workspaceId, t[0].name, await hashPassword(teacherPassword), JSON.stringify({ teacherId: t[0].id })],
      );
    }
    if (s[0]) {
      await query(
        `insert into app_accounts (id, workspace_id, role, login, display_name, password_hash, links) values ($1, $2, 'family', $3, $4, $5, $6) on conflict do nothing`,
        [newId('acc'), inst.workspaceId, s[0].code, s[0].name, await hashPassword(familyPassword), JSON.stringify({ studentIds: [s[0].id] })],
      );
    }
    logins.push({ institute: inst.name, code, teacher: t[0] ? { login: '9000000001', password: teacherPassword } : null, family: s[0] ? { login: s[0].code, password: familyPassword } : null });
  }
  out.owners = fakes.map((f) => ({ institute: f.name, email: f.owner, password: ownerPassword }));
  out.appLogins = logins;
  return json(out);
}
