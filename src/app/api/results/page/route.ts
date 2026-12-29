import type { NextRequest } from 'next/server';
import { requireAccess } from '@/lib/server/access';
import { json } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { DOMAIN, type PageRow, cleanSettings, slugProblem } from '@/lib/server/results';

export const dynamic = 'force-dynamic';

const OWN = /(^|\.)powermytutor\.com$|\.up\.railway\.app$|^localhost$/;

const out = (r: PageRow) => ({
  slug: r.slug,
  domain: r.domain,
  active: r.active,
  settings: cleanSettings(typeof r.settings === 'string' ? JSON.parse(r.settings) : r.settings),
  views: Number(r.views),
});

/** The center's results page: its short name, own domain, on/off and what it shows. */
export async function GET(req: NextRequest) {
  const a = await requireAccess(req);
  if (a.error) return a.error;
  const centerId = req.nextUrl.searchParams.get('centerId') ?? '';
  const { rows } = await (await db()).query<PageRow>(
    `select workspace_id, center_id, slug, domain, active, settings, views from result_pages where workspace_id = $1 and center_id = $2`,
    [a.user.workspaceId, centerId],
  );
  return json({ page: rows[0] ? out(rows[0]) : null });
}

export async function PUT(req: NextRequest) {
  const a = await requireAccess(req, true);
  if (a.error) return a.error;
  const body = (await req.json().catch(() => ({}))) as { centerId?: string; slug?: string; domain?: string; active?: boolean; settings?: unknown };
  const centerId = String(body.centerId ?? '').slice(0, 160);
  const slug = String(body.slug ?? '').trim().toLowerCase();
  const domain = String(body.domain ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (!centerId) return json({ error: 'Missing center.' }, 400);
  const problem = slugProblem(slug);
  if (problem) return json({ error: problem, field: 'slug' }, 400);
  if (domain && (!DOMAIN.test(domain) || OWN.test(domain))) return json({ error: 'Enter a domain like results.yourcenter.in', field: 'domain' }, 400);
  try {
    const { rows } = await (await db()).query<PageRow>(
      `insert into result_pages (workspace_id, center_id, slug, domain, active, settings) values ($1, $2, $3, $4, $5, $6::jsonb)
       on conflict (workspace_id, center_id) do update set
         slug = excluded.slug, domain = excluded.domain, active = excluded.active, settings = excluded.settings, updated_at = now()
       returning workspace_id, center_id, slug, domain, active, settings, views`,
      [a.user.workspaceId, centerId, slug, domain || null, body.active !== false, JSON.stringify(cleanSettings(body.settings))],
    );
    return json({ page: out(rows[0]) });
  } catch (e) {
    const msg = String((e as Error).message);
    if (msg.includes('domain')) return json({ error: 'That domain is already used by another center.', field: 'domain' }, 409);
    if (msg.includes('slug') || msg.includes('unique')) return json({ error: 'That name is taken — try another.', field: 'slug' }, 409);
    throw e;
  }
}
