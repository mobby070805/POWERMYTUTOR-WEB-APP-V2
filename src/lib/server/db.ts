/**
 * Database access for API routes (server only).
 *
 * Production (Railway): node-postgres pool from DATABASE_URL, max 5 connections, idle ones closed
 * after 10 s so the app can sleep. Local development without DATABASE_URL: PGlite — a real Postgres
 * compiled to WebAssembly, stored in .data/pglite — so nothing needs installing.
 */
import { scheduleHousekeeping } from './maintenance';
import { MIGRATIONS } from './migrations';

export type Row = Record<string, unknown>;
export type Query = <T = Row>(sql: string, params?: unknown[]) => Promise<{ rows: T[] }>;

interface Db {
  query: Query;
  tx: <R>(fn: (q: Query) => Promise<R>) => Promise<R>;
}

const g = globalThis as unknown as { __pmtDb?: Promise<Db> };

export function db(): Promise<Db> {
  if (!g.__pmtDb) {
    g.__pmtDb = connect().then(async (d) => {
      await untilReachable(d);
      await migrate(d);
      scheduleHousekeeping(d.query);
      return d;
    });
    // A failed connection shouldn't be cached forever.
    g.__pmtDb.catch(() => (g.__pmtDb = undefined));
  }
  return g.__pmtDb;
}

async function connect(): Promise<Db> {
  const url = process.env.DATABASE_URL?.trim();
  if (url) {
    const { Pool } = await import('pg');
    const pool = new Pool({
      connectionString: url,
      max: 5,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 5_000,
      allowExitOnIdle: true,
      ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
    });
    const query: Query = async (sql, params) => pool.query(sql, params as unknown[]) as never;
    return {
      query,
      tx: async (fn) => {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          const out = await fn((async (sql: string, params?: unknown[]) => client.query(sql, params)) as Query);
          await client.query('COMMIT');
          return out;
        } catch (e) {
          await client.query('ROLLBACK').catch(() => undefined);
          throw e;
        } finally {
          client.release();
        }
      },
    };
  }
  if (process.env.NODE_ENV === 'production') throw new Error('DATABASE_URL is not set.');
  const { PGlite } = await import('@electric-sql/pglite');
  const { mkdirSync } = await import('node:fs');
  const { resolve } = await import('node:path');
  const dir = resolve(process.env.PGLITE_DIR || '.data/pglite');
  mkdirSync(dir, { recursive: true });
  const pg = new PGlite(dir);
  const query: Query = async (sql, params) => pg.query(sql, params) as never;
  // PGlite runs one statement at a time, so a simple lock keeps transactions from interleaving.
  let chain: Promise<unknown> = Promise.resolve();
  return {
    query,
    tx: (fn) => {
      const run = chain.then(() => pg.transaction((t) => fn(((sql: string, params?: unknown[]) => t.query(sql, params)) as Query)));
      chain = run.catch(() => undefined);
      return run;
    },
  };
}

/**
 * Right after a deploy, Railway's private network can take a few seconds to reach the database.
 * Wait for it (up to ~25 s) instead of failing the first requests.
 */
async function untilReachable(d: Db) {
  const transient = /ETIMEDOUT|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ECONNRESET|starting up|Connection terminated/i;
  for (let attempt = 1; ; attempt++) {
    try {
      await d.query('select 1');
      return;
    } catch (e) {
      const err = e as { code?: string; message?: string; errors?: { code?: string }[] };
      const text = [err.code, err.message, ...(err.errors ?? []).map((x) => x.code)].join(' ');
      if (attempt >= 8 || !transient.test(text)) throw e;
      await new Promise((r) => setTimeout(r, 1000 * Math.min(attempt, 5)));
    }
  }
}

async function migrate(d: Db) {
  await d.query(`create table if not exists schema_migrations (version int primary key, applied_at timestamptz not null default now())`);
  const { rows } = await d.query<{ version: number }>(`select version from schema_migrations`);
  const done = new Set(rows.map((r) => Number(r.version)));
  for (const m of MIGRATIONS) {
    if (done.has(m.version)) continue;
    await d.tx(async (q) => {
      for (const stmt of m.sql) await q(stmt);
      await q(`insert into schema_migrations (version) values ($1)`, [m.version]);
    });
  }
}
