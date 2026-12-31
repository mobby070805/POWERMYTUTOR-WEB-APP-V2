import { createHash } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { hashPassword, json, verifyPassword } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { appAllowAttempt, portalToken } from '@/lib/server/appAuth';
import { requireFamily } from '@/lib/server/appFamily';

export const dynamic = 'force-dynamic';

/** A parent changes the password of this child's login: { current, next }. Other phones are signed out; this one stays. */
export async function POST(req: NextRequest) {
  const auth = await requireFamily(req);
  if (auth.error) return auth.error;
  const b = (await req.json().catch(() => null)) as { current?: string; next?: string } | null;
  const current = String(b?.current ?? '');
  const next = String(b?.next ?? '');
  if (next.length < 6) return json({ error: 'The new password must be at least 6 characters.' }, 400);
  if (next.length > 100) return json({ error: 'The new password is too long.' }, 400);
  if (next === current) return json({ error: 'The new password must be different.' }, 400);
  if (!(await appAllowAttempt(`pw:${auth.user.subjectId}`, 5))) return json({ error: 'Too many tries. Please wait 15 minutes.' }, 429);

  const { query } = await db();
  const { rows } = await query<{ password_hash: string }>(`select password_hash from app_accounts where id = $1`, [auth.user.subjectId]);
  if (!rows[0] || !(await verifyPassword(current, rows[0].password_hash))) return json({ error: 'Your current password is wrong.' }, 401);
  await query(`update app_accounts set password_hash = $2 where id = $1`, [auth.user.subjectId, await hashPassword(next)]);
  // This phone (Bearer) or this browser (the web cookie) stays signed in.
  const token = /^Bearer\s+(\S+)$/i.exec(req.headers.get('authorization') ?? '')?.[1] ?? portalToken(req) ?? '';
  const keep = createHash('sha256').update(token).digest('hex');
  await query(`delete from app_sessions where subject_kind = 'account' and subject_id = $1 and token_hash <> $2`, [auth.user.subjectId, keep]);
  return json({ ok: true });
}
