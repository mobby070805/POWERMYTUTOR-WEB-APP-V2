import type { NextRequest } from 'next/server';
import { getSession, hasFreeAccess, isAdmin, isComplimentary, json } from '@/lib/server/auth';
import { db } from '@/lib/server/db';

export const dynamic = 'force-dynamic';

export interface AdminWorkspace {
  id: string;
  name: string;
  owner: string;
  ownerName: string;
  users: number;
  centers: string[];
  students: number;
  records: number;
  bytes: number;
  createdAt: string;
  lastActiveAt: string | null;
  plan: string | null;
  interval: string | null;
  status: string;
  extraBranches: number;
  periodEnd: string | null;
  /** On the admin or free-access list: uses the app without a subscription. */
  free: boolean;
  /** The parents' results link, if set up. */
  resultsSlug: string | null;
  resultsDomain: string | null;
}

/** Platform owner's view: every customer workspace with its size and activity. Admins only. */
export async function GET(req: NextRequest) {
  const user = await getSession(req);
  if (!user) return json({ error: 'Sign in required.' }, 401);
  if (!user.emailVerified || !isAdmin(user.email)) return json({ error: 'Not allowed.' }, 403);
  const { query } = await db();
  const { rows } = await query<{
    id: string;
    name: string;
    created_at: string;
    last_active_at: string | null;
    owner: string | null;
    owner_name: string | null;
    users: string;
    records: string;
    students: string;
    bytes: string;
    centers: string[] | null;
    plan: string | null;
    billing_interval: string | null;
    sub_status: string;
    extra_branches: number;
    current_period_end: string | null;
    results_slug: string | null;
    results_domain: string | null;
  }>(
    `select w.id, w.name, w.created_at, w.last_active_at, w.plan, w.billing_interval, w.sub_status, w.extra_branches, w.current_period_end,
            (select email from users u where u.workspace_id = w.id and u.role = 'owner' order by created_at limit 1) as owner,
            (select name from users u where u.workspace_id = w.id and u.role = 'owner' order by created_at limit 1) as owner_name,
            (select count(*) from users u where u.workspace_id = w.id) as users,
            (select count(*) from records r where r.workspace_id = w.id) as records,
            (select count(*) from records r where r.workspace_id = w.id and r.kind = 'students') as students,
            (select coalesce(sum(pg_column_size(r.data)), 0) from records r where r.workspace_id = w.id) as bytes,
            (select array_agg(r.data->>'name' order by r.data->>'name') from records r where r.workspace_id = w.id and r.kind = 'centers') as centers
       , (select slug from result_pages p where p.workspace_id = w.id order by created_at limit 1) as results_slug
       , (select domain from result_pages p where p.workspace_id = w.id order by created_at limit 1) as results_domain
       from workspaces w
      order by w.created_at desc`,
  );
  const list: AdminWorkspace[] = rows.map((r) => ({
    id: r.id,
    name: r.name,
    owner: r.owner ?? '',
    ownerName: r.owner_name ?? '',
    users: Number(r.users),
    centers: r.centers ?? [],
    students: Number(r.students),
    records: Number(r.records),
    bytes: Number(r.bytes),
    createdAt: new Date(r.created_at).toISOString(),
    lastActiveAt: r.last_active_at ? new Date(r.last_active_at).toISOString() : null,
    plan: r.owner && isComplimentary(r.owner) ? 'pro' : r.plan,
    interval: r.billing_interval,
    status: r.sub_status,
    extraBranches: Number(r.extra_branches ?? 0),
    periodEnd: r.current_period_end ? new Date(r.current_period_end).toISOString() : null,
    free: Boolean(r.owner && hasFreeAccess(r.owner)),
    resultsSlug: r.results_slug,
    resultsDomain: r.results_domain,
  }));
  return json({ workspaces: list });
}
