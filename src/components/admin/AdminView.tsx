'use client';

import { Download, Link2, Loader2, Search, ShieldAlert, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import type { DbHealth } from '@/app/api/admin/health/route';
import type { AdminWorkspace } from '@/app/api/admin/workspaces/route';
import { StatCard } from '@/components/ui/primitives';
import { APP_NAME } from '@/lib/nav';
import { OPEN_STATUSES, branchPrice, planById, price } from '@/lib/plans';

function size(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

function when(iso: string | null) {
  if (!iso) return 'Never';
  const d = new Date(iso);
  const mins = Math.round((Date.now() - d.getTime()) / 60000);
  if (mins < 2) return 'Just now';
  if (mins < 60) return `${mins} min ago`;
  if (mins < 60 * 24) return `${Math.round(mins / 60)} h ago`;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Platform owner's console: one row per customer workspace, with its size and activity. */
export function AdminView() {
  const [list, setList] = useState<AdminWorkspace[] | null>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'forbidden'>('loading');
  const [q, setQ] = useState('');
  const [health, setHealth] = useState<DbHealth | null>(null);

  async function remove(w: AdminWorkspace) {
    const label = w.centers.join(', ') || w.owner;
    const typed = window.prompt(
      `Permanently delete ${label}? This erases the account, its users and all its data — it can’t be undone.

Type the owner’s email to confirm:
${w.owner}`,
    );
    if (typed === null) return;
    if (typed.trim().toLowerCase() !== w.owner.toLowerCase()) return window.alert('The email didn’t match — nothing was deleted.');
    const r = await fetch(`/api/admin/workspaces/${encodeURIComponent(w.id)}`, { method: 'DELETE' });
    const j = (await r.json().catch(() => ({}))) as { error?: string };
    if (!r.ok) return window.alert(j.error || 'Couldn’t delete.');
    setList((l) => (l ?? []).filter((x) => x.id !== w.id));
  }

  /** Support: set up a customer's parents' results link (and own domain) for them. */
  async function resultsLink(w: AdminWorkspace) {
    const slug = window.prompt(`Results link name for ${w.centers[0] || w.owner}
(app.powermytutor.com/c/<name>)`, w.resultsSlug ?? '');
    if (slug === null) return;
    const domain = window.prompt('Their own address (optional), e.g. results.yourcenter.com', w.resultsDomain ?? '');
    if (domain === null) return;
    const r = await fetch(`/api/admin/workspaces/${encodeURIComponent(w.id)}/results-page`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug, domain }),
    });
    const j = (await r.json().catch(() => ({}))) as { page?: { slug: string; domain: string | null }; error?: string };
    if (!r.ok || !j.page) return window.alert(j.error || 'Couldn’t save.');
    setList((l) => (l ?? []).map((x) => (x.id === w.id ? { ...x, resultsSlug: j.page!.slug, resultsDomain: j.page!.domain } : x)));
    window.alert(`Parents’ link: ${window.location.origin}/c/${j.page.slug}${j.page.domain ? `
Own address (after DNS): https://${j.page.domain}` : ''}`);
  }

  useEffect(() => {
    fetch('/api/admin/health', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((h) => h && setHealth(h as DbHealth))
      .catch(() => undefined);
    fetch('/api/admin/workspaces', { cache: 'no-store' }).then(async (r) => {
      if (r.status === 401) return window.location.replace('/login?next=/admin');
      if (r.status === 403) return setState('forbidden');
      setList(((await r.json()) as { workspaces: AdminWorkspace[] }).workspaces);
      setState('ok');
    });
  }, []);

  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (list ?? []).filter((w) => !t || [w.name, w.owner, w.ownerName, ...w.centers].some((x) => x.toLowerCase().includes(t)));
  }, [list, q]);

  const totals = useMemo(() => {
    const l = list ?? [];
    const week = Date.now() - 7 * 86400_000;
    return {
      customers: l.length,
      active: l.filter((w) => w.lastActiveAt && new Date(w.lastActiveAt).getTime() > week).length,
      students: l.reduce((a, w) => a + w.students, 0),
      paying: l.filter((w) => OPEN_STATUSES.includes(w.status)).length,
      // Monthly recurring revenue: yearly plans counted at a twelfth.
      mrr: l.reduce((a, w) => {
        const p = planById(w.plan);
        if (!p || !OPEN_STATUSES.includes(w.status)) return a;
        const yearly = w.interval === 'year';
        const amount = price(p, yearly ? 'year' : 'month') + w.extraBranches * branchPrice(p, yearly ? 'year' : 'month');
        return a + (yearly ? amount / 12 : amount);
      }, 0),
      bytes: l.reduce((a, w) => a + w.bytes, 0),
    };
  }, [list]);

  return (
    <div className="min-h-screen bg-cream-soft">
      <header className="border-b border-ink/10 bg-white">
        <div className="mx-auto flex h-14 max-w-content items-center justify-between px-4 sm:px-8">
          <span className="font-display text-[15px] font-extrabold tracking-tight">
            {APP_NAME} <span className="text-ink-muted">· Admin</span>
          </span>
          <Link href="/dashboard" className="btn-ghost btn-sm">
            My center
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-content px-4 py-6 sm:px-8 sm:py-8">
        {state === 'loading' && (
          <p className="flex items-center gap-2 text-sm text-ink-muted">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading customers…
          </p>
        )}
        {state === 'forbidden' && (
          <div className="card mx-auto max-w-md p-8 text-center">
            <ShieldAlert className="mx-auto h-8 w-8 text-ink-faint" strokeWidth={1.5} />
            <p className="mt-3 font-display font-bold">This page is for the platform owner</p>
            <p className="mt-1 text-sm text-ink-muted">Your account isn’t on the admin list.</p>
          </div>
        )}
        {state === 'ok' && (
          <>
            <h1 className="page-title">Customers</h1>
            <p className="mt-1 text-sm text-ink-muted">Every center’s data is kept separate. Sizes are the space their records take in the database.</p>
            <div className="mt-5 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
              <StatCard label="Customers" value={totals.customers} sub="Workspaces signed up" />
              <StatCard label="Paying" value={totals.paying} sub={`$${Math.round(totals.mrr).toLocaleString('en-US')} a month (MRR)`} />
              <StatCard label="Students" value={totals.students.toLocaleString('en-IN')} sub="Across all customers" />
              <StatCard label="Data stored" value={size(totals.bytes)} sub="Records, all customers" />
            </div>

            <section className="card mt-4 overflow-hidden">
              <div className="border-b border-ink/[0.07] p-3 sm:p-4">
                <div className="relative max-w-sm">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" strokeWidth={1.8} />
                  <input className="input rounded-full pl-9" placeholder="Search center, owner or email" value={q} onChange={(e) => setQ(e.target.value)} />
                </div>
              </div>
              {rows.length === 0 ? (
                <p className="p-8 text-center text-sm text-ink-muted">{list?.length ? 'No customer matches.' : 'No customers yet — sign-ups appear here.'}</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="table-base">
                    <thead>
                      <tr>
                        <th>Center</th>
                        <th>Owner</th>
                        <th>Plan</th>
                        <th className="text-right">Students</th>
                        <th className="text-right">Records</th>
                        <th className="text-right">Size</th>
                        <th>Joined</th>
                        <th>Last active</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((w) => (
                        <tr key={w.id}>
                          <td>
                            <span className="block font-medium text-ink">{w.centers.join(', ') || <span className="text-ink-muted">Not set up yet</span>}</span>
                            <span className="num block text-[11px] text-ink-faint">{w.id}</span>
                            {w.resultsSlug && (
                              <a className="block text-[12px] font-medium text-ink underline" href={`/c/${w.resultsSlug}`} target="_blank" rel="noreferrer">
                                /c/{w.resultsSlug}
                                {w.resultsDomain ? ` · ${w.resultsDomain}` : ''}
                              </a>
                            )}
                          </td>
                          <td>
                            <span className="block text-ink">{w.ownerName}</span>
                            <span className="block text-[12px] text-ink-muted">{w.owner}</span>
                          </td>
                          <td className="whitespace-nowrap">
                            <span className="block text-ink">
                              {planById(w.plan)?.name ?? '—'}
                              {w.extraBranches > 0 && <span className="text-ink-muted"> +{w.extraBranches} br.</span>}
                            </span>
                            <span className={`block text-[12px] ${OPEN_STATUSES.includes(w.status) || w.free ? 'text-green' : w.status === 'none' ? 'text-ink-faint' : 'text-danger'}`}>
                              {w.free && !OPEN_STATUSES.includes(w.status) ? 'Free' : w.status === 'none' ? 'Not paid' : w.status.replace('_', ' ')}
                              {w.interval === 'year' ? ' · yearly' : ''}
                            </span>
                          </td>
                          <td className="num text-right">{w.students}</td>
                          <td className="num text-right text-ink-muted">{w.records.toLocaleString('en-IN')}</td>
                          <td className="num text-right">{size(w.bytes)}</td>
                          <td className="whitespace-nowrap text-ink-soft">{when(w.createdAt)}</td>
                          <td className="whitespace-nowrap text-ink-soft">{when(w.lastActiveAt)}</td>
                          <td className="text-right">
                            <span className="inline-flex">
                              <a className="icon-btn h-8 w-8" href={`/api/admin/workspaces/${encodeURIComponent(w.id)}`} title="Download this customer’s data (JSON)">
                                <Download className="h-4 w-4" strokeWidth={1.8} />
                              </a>
                              <button className="icon-btn h-8 w-8" onClick={() => resultsLink(w)} title="Set up the parents’ results link">
                                <Link2 className="h-4 w-4" strokeWidth={1.8} />
                              </button>
                              <button className="icon-btn h-8 w-8 hover:text-danger" onClick={() => remove(w)} title="Delete this customer permanently">
                                <Trash2 className="h-4 w-4" strokeWidth={1.8} />
                              </button>
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {health && <DatabaseCard h={health} />}
          </>
        )}
      </main>
    </div>
  );
}

const TABLE_LABELS: Record<string, string> = {
  records: 'Customer data (students, marks, fees…)',
  workspaces: 'Customer accounts',
  users: 'Logins',
  sessions: 'Signed-in devices',
  login_attempts: 'Login rate-limit counters',
  email_tokens: 'Email links (confirm / reset)',
  webhook_events: 'Payment notifications',
  result_pages: 'Parents’ results pages',
  result_shares: 'Old single-result links',
  student_photos: 'Student photos',
  schema_migrations: 'Database version',
};

/** Size and shape of the database, so growth and housekeeping are visible at a glance. */
function DatabaseCard({ h }: { h: DbHealth }) {
  return (
    <section className="card mt-4 overflow-hidden">
      <div className="flex flex-wrap items-end justify-between gap-2 border-b border-ink/[0.07] p-4">
        <div>
          <h2 className="font-display text-[17px] font-extrabold">Database</h2>
          <p className="text-[13px] text-ink-muted">
            Postgres {h.postgres} · schema v{h.schemaVersion}
            {h.serverStartedAt ? ` · up since ${when(h.serverStartedAt)}` : ''} · expired logins and old notifications are cleared every 6 hours
          </p>
        </div>
        <p className="text-right text-[13px] text-ink-soft">
          <span className="num font-display text-lg font-extrabold text-ink">{size(h.databaseBytes)}</span> data
          {h.walBytes != null && <span className="block text-[12px] text-ink-muted">+ {size(h.walBytes)} write-ahead log (crash safety)</span>}
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="table-base">
          <thead>
            <tr>
              <th>Table</th>
              <th className="text-right">Rows</th>
              <th className="text-right">Size</th>
              <th>Last tidy-up</th>
            </tr>
          </thead>
          <tbody>
            {h.tables.map((t) => (
              <tr key={t.name}>
                <td>
                  <span className="block font-medium text-ink">{TABLE_LABELS[t.name] ?? t.name}</span>
                  <span className="num block text-[11px] text-ink-faint">{t.name}</span>
                </td>
                <td className="num text-right">{t.rows.toLocaleString('en-IN')}</td>
                <td className="num text-right">{size(t.bytes)}</td>
                <td className="whitespace-nowrap text-ink-soft">{t.lastVacuum ? when(t.lastVacuum) : 'Not needed yet'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
