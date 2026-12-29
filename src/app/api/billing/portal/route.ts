import type { NextRequest } from 'next/server';
import { appOrigin, getSession, json, sameOrigin } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { portalLink } from '@/lib/server/dodo';

export const dynamic = 'force-dynamic';

/** A one-time link to Dodo's customer portal: card, invoices, cancel. */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: 'Bad origin.' }, 403);
  const user = await getSession(req);
  if (!user) return json({ error: 'Sign in required.' }, 401);
  const { rows } = await (await db()).query<{ c: string | null }>(`select dodo_customer_id as c from workspaces where id = $1`, [user.workspaceId]);
  if (!rows[0]?.c) return json({ error: 'No billing account yet.' }, 404);
  try {
    const { link } = await portalLink(rows[0].c, `${appOrigin(req)}/settings#billing`);
    return json({ url: link });
  } catch (e) {
    console.error('dodo portal', e);
    return json({ error: 'Couldn’t open billing right now. Try again in a moment.' }, 502);
  }
}
