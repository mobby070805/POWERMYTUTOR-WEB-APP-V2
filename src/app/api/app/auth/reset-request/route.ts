import type { NextRequest } from 'next/server';
import { json, newId } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { appAllowAttempt, appAttemptKeys } from '@/lib/server/appAuth';
import { adminsOf, notify } from '@/lib/server/appNotify';
import { loadRegion, phoneProblem, teacherLogin } from '@/lib/server/appRegion';

export const dynamic = 'force-dynamic';

/**
 * A teacher or parent forgot their password: { door: 'teacher' | 'family', code, login }.
 * Tells the institute's Admin, who resets it and sends it on WhatsApp. Once the institute code is right,
 * it always answers the same way, so it can't be used to find out who has a login. At most 3 a day per login.
 */
export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => null)) as { door?: string; code?: string; login?: string } | null;
  const door = b?.door === 'family' ? 'family' : b?.door === 'teacher' ? 'teacher' : '';
  const code = String(b?.code ?? '').trim().toUpperCase();
  const raw = String(b?.login ?? '').trim();
  if (!door || !code || !raw) return json({ error: 'Enter the institute code and your login.' }, 400);
  for (const k of appAttemptKeys(req, `reset:${code}:${raw}`)) if (!(await appAllowAttempt(k, 10))) return json({ error: 'Too many tries. Please wait 15 minutes.' }, 429);

  const { query } = await db();
  const { rows: ws } = await query<{ workspace_id: string }>(`select workspace_id from app_institute_codes where code = $1`, [code]);
  const workspaceId = ws[0]?.workspace_id;
  if (!workspaceId) return json({ error: 'No institute has this code. Check it with your institute.' }, 404);
  await loadRegion(workspaceId, query);
  const login = door === 'teacher' ? teacherLogin(workspaceId, raw) : raw;
  const { rows } = await query<{ id: string; display_name: string; login: string }>(
    `select id, display_name, login from app_accounts where workspace_id = $1 and role = $2 and login = $3`,
    [workspaceId, door, login],
  );
  const a = rows[0];
  if (a) {
    const { rows: today } = await query<{ n: number }>(`select count(*)::int as n from app_reset_requests where account_id = $1 and created_at > now() - interval '1 day'`, [a.id]);
    if ((today[0]?.n ?? 0) < 3) {
      const id = newId('rr');
      await query(`insert into app_reset_requests (id, workspace_id, account_id) values ($1, $2, $3)`, [id, workspaceId, a.id]);
      const label = door === 'teacher' ? `Teacher · mobile ${a.login}` : `Parent of ${a.display_name} · ${a.login}`;
      void adminsOf(workspaceId)
        .then((admins) => notify(workspaceId, admins, { kind: 'reset', title: `${a.display_name} needs a new password`, body: `${label}. Tap to reset it and send it on WhatsApp.`, url: '/reset-requests', dedupe: `rr:${id}` }))
        .catch(() => undefined);
    }
  }
  return json({ ok: true });
}
