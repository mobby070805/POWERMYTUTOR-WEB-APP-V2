import type { NextRequest } from 'next/server';
import { getSession, isAdmin, json, sameOrigin } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { DOMAIN, slugProblem } from '@/lib/server/results';

export const dynamic = 'force-dynamic';

const OWN = /(^|\.)powermytutor\.com$|\.up\.railway\.app$|^localhost$/;

/**
 * Support: set up (or change) a customer's parents' results link (their existing one, else their first center) — the same
 * thing the owner can do under Results. Only the link settings are written; their data isn't touched.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return json({ error: 'Bad origin.' }, 403);
  const user = await getSession(req);
  if (!user) return json({ error: 'Sign in required.' }, 401);
  if (!user.emailVerified || !isAdmin(user.email)) return json({ error: 'Not allowed.' }, 403);
  const { id } = await params;
  const body = (await req.json().catch(() => ({}))) as { slug?: string; domain?: string };
  const slug = String(body.slug ?? '').trim().toLowerCase();
  const domain = String(body.domain ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  const problem = slugProblem(slug);
  if (problem) return json({ error: problem }, 400);
  if (domain && (!DOMAIN.test(domain) || OWN.test(domain))) return json({ error: 'Enter a domain like results.yourcenter.in' }, 400);

  const { query } = await db();
  // Their existing link if they have one; otherwise their first center.
  const { rows: centers } = await query<{ id: string }>(
    `select center_id as id from result_pages where workspace_id = $1
     union all
     select id from (select id from records where workspace_id = $1 and kind = 'centers' order by updated_at asc limit 1) c
     limit 1`,
    [id],
  );
  if (!centers[0]) return json({ error: 'This customer hasn’t set up a center yet.' }, 400);
  try {
    const { rows } = await query<{ slug: string; domain: string | null }>(
      `insert into result_pages (workspace_id, center_id, slug, domain) values ($1, $2, $3, $4)
       on conflict (workspace_id, center_id) do update set slug = excluded.slug, domain = excluded.domain, updated_at = now()
       returning slug, domain`,
      [id, centers[0].id, slug, domain || null],
    );
    return json({ page: rows[0] });
  } catch (e) {
    const msg = String((e as Error).message);
    if (msg.includes('domain')) return json({ error: 'That domain is already used by another center.' }, 409);
    if (msg.includes('slug') || msg.includes('unique')) return json({ error: 'That link name is taken.' }, 409);
    throw e;
  }
}
