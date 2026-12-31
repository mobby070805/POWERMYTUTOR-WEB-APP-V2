import type { NextRequest } from 'next/server';
import { getSession, isAdmin, json } from '@/lib/server/auth';
import { db } from '@/lib/server/db';

export const dynamic = 'force-dynamic';

export interface DbHealth {
  databaseBytes: number;
  walBytes: number | null;
  tables: { name: string; rows: number; bytes: number; lastVacuum: string | null }[];
  schemaVersion: number;
  serverStartedAt: string | null;
  postgres: string;
}

/** Admin only: how big the database is and what takes the space — sizes and counts, never contents. */
export async function GET(req: NextRequest) {
  const user = await getSession(req);
  if (!user) return json({ error: 'Sign in required.' }, 401);
  if (!user.emailVerified || !isAdmin(user.email)) return json({ error: 'Not allowed.' }, 403);
  const { query } = await db();
  const [size, tables, version, started, pg] = await Promise.all([
    query<{ b: string }>(`select pg_database_size(current_database()) as b`),
    query<{ name: string; rows: string; bytes: string; vac: string | null }>(
      `select relname as name, n_live_tup as rows, pg_total_relation_size(relid) as bytes,
              greatest(last_vacuum, last_autovacuum) as vac
         from pg_stat_user_tables order by pg_total_relation_size(relid) desc`,
    ),
    query<{ v: number }>(`select coalesce(max(version), 0) as v from schema_migrations`),
    query<{ t: string | null }>(`select pg_postmaster_start_time() as t`).catch(() => ({ rows: [{ t: null }] })),
    query<{ v: string }>(`select split_part(version(), ' ', 2) as v`),
  ]);
  // Exact row counts (the statistics view only estimates, and tables here are small).
  const known = ['records', 'workspaces', 'users', 'sessions', 'login_attempts', 'email_tokens', 'webhook_events', 'result_shares', 'result_pages', 'student_photos', 'schema_migrations'];
  const present = tables.rows.map((t) => t.name).filter((n) => known.includes(n));
  const counts = present.length
    ? await query<{ name: string; n: string }>(present.map((n) => `select '${n}' as name, count(*) as n from ${n}`).join(' union all '))
    : { rows: [] };
  const exact = new Map(counts.rows.map((c) => [c.name, Number(c.n)]));
  // The write-ahead log lives beside the data; reading its size needs a monitoring role, so it's optional.
  const wal = await query<{ b: string }>(`select coalesce(sum(size), 0) as b from pg_ls_waldir()`).catch(() => null);
  const body: DbHealth = {
    databaseBytes: Number(size.rows[0]?.b ?? 0),
    walBytes: wal ? Number(wal.rows[0]?.b ?? 0) : null,
    tables: tables.rows.map((t) => ({ name: t.name, rows: exact.get(t.name) ?? Number(t.rows), bytes: Number(t.bytes), lastVacuum: t.vac ? new Date(t.vac).toISOString() : null })),
    schemaVersion: Number(version.rows[0]?.v ?? 0),
    serverStartedAt: started.rows[0]?.t ? new Date(started.rows[0].t).toISOString() : null,
    postgres: pg.rows[0]?.v ?? '',
  };
  return json(body);
}
