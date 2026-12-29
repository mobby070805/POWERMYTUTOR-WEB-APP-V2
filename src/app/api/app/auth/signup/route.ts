import type { NextRequest } from 'next/server';
import { EMAIL, allowAttempt, attemptKeys, hashPassword, json, newId } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { passwordSignupsEnabled } from '@/lib/server/email';
import { sendVerification } from '@/lib/server/verification';
import { createAppSession } from '@/lib/server/appAuth';
import { upsertRecord } from '@/lib/server/appOwner';
import { createEmptyCenter } from '@/lib/seed';
import { countryOf } from '@/lib/server/appRegion';
import { setSetting } from '@/lib/server/appLeave';

export const dynamic = 'force-dynamic';

/**
 * A new academy owner signs up from the app. Same rules as the website's sign-up (same checks, same
 * "confirm your email" mail, same plan / trial rules afterwards), so the same email and password work
 * on app.powermytutor.com too. Also creates the academy itself (what the website's first-time setup
 * does), so the owner goes straight on to "What does your academy teach?".
 * Body: { name, email, password, academy } → { token, role }.
 */
export async function POST(req: NextRequest) {
  if (process.env.ALLOW_SIGNUPS === 'false') return json({ error: 'Sign-ups are closed right now.' }, 403);
  if (!passwordSignupsEnabled()) return json({ error: 'Sign-up from the app opens soon. Please sign up on app.powermytutor.com.' }, 403);
  const body = ((await req.json().catch(() => null)) ?? {}) as { name?: string; email?: string; password?: string; academy?: string; country?: string };
  const name = String(body.name ?? '').trim().slice(0, 80);
  const email = String(body.email ?? '').trim().toLowerCase().slice(0, 200);
  const password = String(body.password ?? '');
  const academy = String(body.academy ?? '').trim().slice(0, 100);
  // The academy's country (currency, time zone, phone code); India when not chosen.
  const country = countryOf(String(body.country ?? 'IN'));
  if (!name) return json({ error: 'Enter your name.', field: 'name' }, 400);
  if (!academy) return json({ error: 'Enter your academy’s name.', field: 'academy' }, 400);
  if (!EMAIL.test(email)) return json({ error: 'Enter a valid email address.', field: 'email' }, 400);
  if (password.length < 8) return json({ error: 'Use at least 8 characters for your password.', field: 'password' }, 400);
  if (password.length > 200) return json({ error: 'That password is too long.', field: 'password' }, 400);
  if (!(await allowAttempt(attemptKeys(req, email)[1], 20, 60))) return json({ error: 'Too many attempts. Try again in an hour.' }, 429);

  const { tx } = await db();
  const passwordHash = await hashPassword(password);
  try {
    const created = await tx(async (q) => {
      const existing = await q(`select 1 from users where email = $1`, [email]);
      if (existing.rows.length) throw Object.assign(new Error('exists'), { code: 'EXISTS' });
      const workspaceId = newId('ws');
      const userId = newId('usr');
      await q(`insert into workspaces (id, name) values ($1, $2)`, [workspaceId, academy]);
      await q(`insert into users (id, workspace_id, email, name, password_hash, role, last_login_at) values ($1, $2, $3, $4, $5, 'owner', now())`, [
        userId,
        workspaceId,
        email,
        name,
        passwordHash,
      ]);
      // The academy (a "center"), written the way the website's first-time setup writes it.
      const centerId = newId('ctr');
      const { center, groups } = createEmptyCenter(academy, centerId);
      center.directorName = name;
      center.email = email;
      await upsertRecord(q, workspaceId, 'centers', centerId, centerId, center);
      for (const g of groups) await upsertRecord(q, workspaceId, 'groups', g.id, centerId, g);
      if (country.code !== 'IN') await setSetting(q, workspaceId, 'region', { country: country.code, timeZone: country.zones[0], symbol: '' });
      return { userId, workspaceId };
    });
    // The account exists either way; if the email fails, the app offers "Send again".
    await sendVerification(req, { id: created.userId, email, name }).catch((e) => console.error('verify email', e));
    const token = await createAppSession({ role: 'owner', subjectKind: 'user', subjectId: created.userId, workspaceId: created.workspaceId }, req);
    return json({ token, role: 'owner' });
  } catch (e) {
    if ((e as { code?: string }).code === 'EXISTS') return json({ error: 'An account with this email already exists. Sign in instead.', field: 'email' }, 409);
    throw e;
  }
}
