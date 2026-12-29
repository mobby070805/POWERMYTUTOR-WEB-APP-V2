import type { NextRequest } from 'next/server';
import { createHash, randomInt } from 'node:crypto';
import { EMAIL, allowAttempt, attemptKeys, json } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { sendResetCodeEmail } from '@/lib/server/email';

export const dynamic = 'force-dynamic';

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

/**
 * Admin "forgot password" in the app: emails a 6-digit code (10 minutes). Always answers the same way,
 * so it can't be used to find out which emails have an account. At most one email a minute.
 */
export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => null)) as { email?: string } | null;
  const email = String(b?.email ?? '').trim().toLowerCase();
  if (!EMAIL.test(email)) return json({ error: 'Enter a valid email address.' }, 400);
  const [byEmail, byIp] = attemptKeys(req, email);
  if (!(await allowAttempt(`appreset:${byEmail}`, 5, 60)) || !(await allowAttempt(`appreset:${byIp}`, 20, 60))) {
    return json({ error: 'Too many requests. Try again in an hour.' }, 429);
  }
  const { query } = await db();
  const { rows } = await query<{ id: string }>(`select id from users where email = $1`, [email]);
  if (rows[0]) {
    const { rows: last } = await query<{ recent: boolean }>(`select sent_at > now() - interval '60 seconds' as recent from app_reset_codes where email = $1`, [email]);
    if (!last[0]?.recent) {
      const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
      await query(
        `insert into app_reset_codes (email, code_hash, expires_at, tries, sent_at) values ($1, $2, now() + interval '10 minutes', 0, now())
         on conflict (email) do update set code_hash = excluded.code_hash, expires_at = excluded.expires_at, tries = 0, sent_at = now()`,
        [email, sha(`${email}:${code}`)],
      );
      await sendResetCodeEmail(email, code).catch((e) => console.error('reset code email', e));
    }
  }
  return json({ ok: true });
}
