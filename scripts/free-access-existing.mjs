// Launch day, once: every academy that already exists gets free access (no trial, no payment, no limits).
// New academies that sign up afterwards get the 5-day trial and pay as usual.
//
// Only adds or switches on a row in app_workspace_controls (free_access = true). Touches no student,
// fee, mark or account data. Safe to run twice.
//
//   Check first (changes nothing):   node scripts/free-access-existing.mjs
//   Then apply:                      node scripts/free-access-existing.mjs --apply
//   Only academies created before a time:  --before 2026-12-31T18:30:00Z   (default: now)
//
// Uses DATABASE_URL (Railway). For a local test copy instead: --pglite .data/pglite-copy
const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const apply = args.includes('--apply');
const before = opt('--before') ?? new Date().toISOString();
if (Number.isNaN(Date.parse(before))) throw new Error(`Not a date: ${before}`);

let query;
let close;
const dir = opt('--pglite');
if (dir) {
  const { PGlite } = await import('@electric-sql/pglite');
  const pg = new PGlite(dir);
  query = (sql, params) => pg.query(sql, params);
  close = () => pg.close();
} else {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) throw new Error('DATABASE_URL is not set.');
  const { default: pgmod } = await import('pg');
  const pool = new pgmod.Pool({ connectionString: url, max: 1, ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined });
  query = (sql, params) => pool.query(sql, params);
  close = () => pool.end();
}

try {
  const { rows } = await query(
    `select w.id, w.name, w.created_at, coalesce(c.free_access, false) as free_access,
            (select u.email from users u where u.workspace_id = w.id and u.role = 'owner' order by u.created_at limit 1) as email
       from workspaces w
       left join app_workspace_controls c on c.workspace_id = w.id
      where w.created_at < $1
      order by w.created_at`,
    [before],
  );
  const todo = rows.filter((r) => !r.free_access);
  console.log(`Academies created before ${before}: ${rows.length}`);
  console.log(`Already free: ${rows.length - todo.length}`);
  console.log(`Will get free access: ${todo.length}`);
  for (const r of todo) console.log(`  - ${r.name || '(no name)'}  ${r.email ?? ''}`);
  if (!apply) {
    console.log('\nNothing changed. Run again with --apply to switch free access on.');
  } else {
    let n = 0;
    for (const r of todo) {
      await query(
        `insert into app_workspace_controls (workspace_id, free_access, note, updated_at, updated_by)
         values ($1, true, 'Existing client at launch: free', now(), 'launch')
         on conflict (workspace_id) do update set free_access = true, updated_at = now(), updated_by = 'launch',
           note = case when app_workspace_controls.note = '' then 'Existing client at launch: free' else app_workspace_controls.note end`,
        [r.id],
      );
      n++;
    }
    console.log(`\nDone: free access switched on for ${n} academies.`);
  }
} finally {
  await close();
}
