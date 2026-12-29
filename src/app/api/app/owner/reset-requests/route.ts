import type { NextRequest } from 'next/server';
import { hashPassword, json } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { randomPassword, requireOwner } from '@/lib/server/appOwner';

export const dynamic = 'force-dynamic';

const parse = <T,>(d: unknown) => (typeof d === 'string' ? JSON.parse(d) : d) as T;

/** Teachers' and parents' "I forgot my password" requests, newest first (open ones, plus the last 7 days' handled ones). */
export async function GET(req: NextRequest) {
  const auth = await requireOwner(req);
  if (auth.error) return auth.error;
  const ws = auth.user.workspaceId;
  const { query } = await db();
  const { rows } = await query<{ id: string; account_id: string; created_at: string; handled_at: string | null; role: string; login: string; display_name: string; links: unknown }>(
    `select r.id, r.account_id, r.created_at, r.handled_at, a.role, a.login, a.display_name, a.links
       from app_reset_requests r join app_accounts a on a.id = r.account_id
      where r.workspace_id = $1 and (r.handled_at is null or r.handled_at > now() - interval '7 days')
      order by r.handled_at nulls first, r.created_at desc limit 100`,
    [ws],
  );
  // The phone to send the new password to: the teacher's own mobile, or the parent's mobile.
  const { rows: st } = await query<{ id: string; phone: string }>(`select id, data->>'parentPhone' as phone from records where workspace_id = $1 and kind = 'students'`, [ws]);
  const parentPhone = new Map(st.map((s) => [s.id, s.phone ?? '']));
  // One row per person: their latest request.
  const seen = new Set<string>();
  const list = rows.filter((r) => (seen.has(r.account_id) ? false : (seen.add(r.account_id), true)));
  return json({
    requests: list.map((r) => {
      const links = parse<{ studentIds?: string[] }>(r.links) ?? {};
      return {
        id: r.id, accountId: r.account_id, role: r.role, login: r.login, name: r.display_name,
        phone: r.role === 'teacher' ? r.login : parentPhone.get(links.studentIds?.[0] ?? '') ?? '',
        at: new Date(r.created_at).toISOString(), handledAt: r.handled_at ? new Date(r.handled_at).toISOString() : null,
      };
    }),
  });
}

/**
 *   { action: 'reset', id, password? } → the Admin's own password (6+), or a random one; returned ONCE to share; request handled
 *   { action: 'dismiss', id } → handled without a change
 */
export async function POST(req: NextRequest) {
  const auth = await requireOwner(req);
  if (auth.error) return auth.error;
  const ws = auth.user.workspaceId;
  const b = (await req.json().catch(() => null)) as { action?: string; id?: string; password?: string } | null;
  const { query } = await db();
  const { rows } = await query<{ account_id: string }>(`select account_id from app_reset_requests where id = $1 and workspace_id = $2`, [String(b?.id ?? ''), ws]);
  const accountId = rows[0]?.account_id;
  if (!accountId) return json({ error: 'Request not found.' }, 404);
  if (b?.action === 'dismiss') {
    await query(`update app_reset_requests set handled_at = now() where account_id = $1 and handled_at is null`, [accountId]);
    return json({ ok: true });
  }
  if (b?.action !== 'reset') return json({ error: 'Unknown action.' }, 400);
  const own = String(b?.password ?? '').trim();
  if (own && own.length < 6) return json({ error: 'The password must be at least 6 characters.' }, 400);
  if (own.length > 100) return json({ error: 'That password is too long.' }, 400);
  const password = own || randomPassword();
  await query(`update app_accounts set password_hash = $2 where id = $1 and workspace_id = $3`, [accountId, await hashPassword(password), ws]);
  await query(`delete from app_sessions where subject_kind = 'account' and subject_id = $1`, [accountId]);
  await query(`update app_reset_requests set handled_at = now() where account_id = $1 and handled_at is null`, [accountId]);
  return json({ ok: true, password });
}
