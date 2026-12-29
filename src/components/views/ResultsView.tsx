'use client';

import { Check, Copy, Eye, Globe, Loader2 } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { ExamCodes } from '@/components/results/ExamCodes';
import { ResultsExplorer } from '@/components/results/ResultsExplorer';
import { WhatsAppLogo } from '@/components/ui/WhatsAppLogo';
import { CardHeader, Field, PageHeader } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';
import { todayISO } from '@/lib/format';
import { DEFAULT_SETTINGS, type PageSettings, explore } from '@/lib/results';
import { useStore } from '@/lib/store';

interface Page {
  slug: string;
  domain: string | null;
  active: boolean;
  settings: PageSettings;
  views: number;
}

const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);

const chip = (on: boolean) =>
  `pill border px-3 py-1.5 text-[13px] ${on ? 'border-brand bg-brand text-white' : 'border-ink/15 bg-white text-ink-soft hover:border-ink/30'}`;

/**
 * Results: the center's one link for parents. Every class, every exam type, every test and the
 * overall ranking — computed from the marks, so it's always current. Here the center sets the
 * link up, chooses what it shows, and sees exactly what parents see.
 */
export function ResultsView() {
  const { center, classes, groups, allExams, students, subjects, batches, markIndex } = useStore();
  const toast = useToast();
  const params = useSearchParams();
  const [page, setPage] = useState<Page | null | undefined>(undefined);
  const [editing, setEditing] = useState(false);
  const [slug, setSlug] = useState('');
  const [domain, setDomain] = useState('');
  const [error, setError] = useState<{ field?: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch(`/api/results/page?centerId=${encodeURIComponent(center.id)}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { page: null }))
      .then((j: { page: Page | null }) => {
        setPage(j.page);
        setSlug(j.page?.slug ?? slugify(center.code || center.name));
        setDomain(j.page?.domain ?? '');
      })
      .catch(() => setPage(null));
  }, [center.id, center.code, center.name]);

  async function save(next: { slug?: string; domain?: string; active?: boolean; settings?: PageSettings }, done?: string) {
    setBusy(true);
    setError(null);
    const body = {
      centerId: center.id,
      slug: next.slug ?? page?.slug ?? slug,
      domain: next.domain ?? page?.domain ?? '',
      active: next.active ?? page?.active ?? true,
      settings: next.settings ?? page?.settings ?? DEFAULT_SETTINGS,
    };
    const res = await fetch('/api/results/page', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const json = (await res.json().catch(() => ({}))) as { page?: Page; error?: string; field?: string };
    setBusy(false);
    if (!res.ok || !json.page) {
      setError({ field: json.field, text: json.error || 'Couldn’t save.' });
      return false;
    }
    setPage(json.page);
    if (done) toast(done);
    return true;
  }

  const settings = page?.settings ?? DEFAULT_SETTINGS;
  const view = useMemo(
    () =>
      explore(
        { center, classes, groups, exams: allExams, students, subjects, batches, markIndex },
        settings,
        { batchId: params.get('batch') ?? undefined, groupId: params.get('type') ?? undefined, test: params.get('test') ?? undefined },
        todayISO(),
        'all',
      ),
    [center, classes, groups, allExams, students, subjects, batches, markIndex, settings, params],
  );

  const url = page ? `${window.location.origin}/c/${page.slug}` : '';
  const wa = `https://wa.me/?text=${encodeURIComponent(`*Exam results — ${center.name}*\nEvery test with rank and percentage, by class:\n${url}`)}`;

  // Toggle one id; an empty list means "all", so the last one can't be ticked off.
  const toggle = (list: string[], all: string[], id: string) => {
    const current = list.length ? list : all;
    const next = current.includes(id) ? current.filter((x) => x !== id) : [...current, id];
    if (!next.length) return null;
    return next.length === all.length ? [] : next;
  };
  const yearClasses = classes.filter((c) => allExams.some((e) => e.classId === c.id && e.academicYear === center.activeYear));
  const yearGroups = groups.filter((g) => allExams.some((e) => e.groupId === g.id && e.academicYear === center.activeYear));

  if (page === undefined) {
    return (
      <div>
        <PageHeader title="Results" />
        <p className="flex items-center gap-2 text-sm text-ink-muted">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading…
        </p>
      </div>
    );
  }

  const setupForm = (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (await save({ slug, domain }, page ? 'Saved' : 'Your results link is ready')) setEditing(false);
      }}
      className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2"
      noValidate
    >
      <Field label="Link name" error={error?.field === 'slug' ? error.text : undefined} hint={`app.powermytutor.com/c/${slug || 'your-center'}`}>
        <input className="input" value={slug} onChange={(e) => setSlug(slugify(e.target.value))} placeholder="yourcenter" />
      </Field>
      <Field label="Your own address (optional)" error={error?.field === 'domain' ? error.text : undefined} hint="e.g. results.yourcenter.com">
        <input className="input" value={domain} onChange={(e) => setDomain(e.target.value.trim().toLowerCase())} placeholder="results.yourcenter.in" />
      </Field>
      {error && !error.field && <p className="text-[13px] font-medium text-danger sm:col-span-2">{error.text}</p>}
      <div className="flex gap-2 sm:col-span-2">
        <button className="btn-primary btn-sm" disabled={busy || slug.length < 3}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          {page ? 'Save' : 'Create my results link'}
        </button>
        {page && (
          <button type="button" className="btn-ghost btn-sm" onClick={() => setEditing(false)}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );

  return (
    <div>
      <PageHeader
        title="Results"
        description="One link for parents: every class, every test and the overall ranking — always up to date as you enter marks."
      />

      <section className="card card-pad">
        <CardHeader title="Your results link" sub="The same link for every parent. Share it once — new results appear on it automatically." />
        {!page || editing ? (
          setupForm
        ) : (
          <div className="mt-4 space-y-3">
            <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
              <input className="input num flex-1 bg-cream-soft text-[13px]" readOnly value={url} onFocus={(e) => e.target.select()} />
              <div className="flex flex-wrap gap-2">
                <CopyButton url={url} />
                <a className="btn-primary btn-sm" href={wa} target="_blank" rel="noreferrer">
                  <WhatsAppLogo className="h-4 w-4" />
                  Share on WhatsApp
                </a>
                <a className="btn-ghost btn-sm" href={url} target="_blank" rel="noreferrer">
                  Open
                </a>
                <button className="btn-ghost btn-sm" onClick={() => setEditing(true)}>
                  Change
                </button>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
              <span className="flex items-center gap-1.5 text-ink-muted">
                <Eye className="h-4 w-4" strokeWidth={1.8} /> Opened {page.views.toLocaleString('en-IN')} times
              </span>
              <label className="flex cursor-pointer items-center gap-2 font-medium">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-[#1C1917]"
                  checked={page.active}
                  onChange={(e) => save({ active: e.target.checked }, e.target.checked ? 'Results link is live' : 'Results link switched off')}
                />
                {page.active ? 'Live — parents can open it' : 'Switched off'}
              </label>
            </div>
            {page.domain && (
              <p className="flex items-start gap-2 rounded-2xl bg-cream-soft p-3 text-[13px] text-ink-soft">
                <Globe className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.8} />
                <span>
                  Own address: <span className="font-semibold text-ink">{page.domain}</span>. Once its DNS points to us and we’ve connected it, the same page opens there
                  too. Ask Power My Tutor support for the DNS record to add.
                </span>
              </p>
            )}
          </div>
        )}
      </section>

      {page && (
        <section className="card card-pad mt-4">
          <CardHeader title="What parents can see" sub={`Results of ${center.activeYear}. Untick anything you don’t want on the link.`} />
          <div className="mt-4 space-y-4">
            <div>
              <span className="label">{center.levelLabelPlural || 'Classes'}</span>
              <div className="flex flex-wrap gap-1.5">
                {yearClasses.map((c) => {
                  const on = !settings.classIds.length || settings.classIds.includes(c.id);
                  return (
                    <button
                      key={c.id}
                      className={chip(on)}
                      aria-pressed={on}
                      onClick={() => {
                        const next = toggle(settings.classIds, yearClasses.map((x) => x.id), c.id);
                        if (next) save({ settings: { ...settings, classIds: next } });
                      }}
                    >
                      {on && <Check className="h-3 w-3" strokeWidth={2.6} />}
                      {c.name}
                    </button>
                  );
                })}
                {yearClasses.length === 0 && <span className="text-[13px] text-ink-muted">No exams this year yet.</span>}
              </div>
            </div>
            <div>
              <span className="label">Exam types</span>
              <div className="flex flex-wrap gap-1.5">
                {yearGroups.map((g) => {
                  const on = !settings.groupIds.length || settings.groupIds.includes(g.id);
                  return (
                    <button
                      key={g.id}
                      className={chip(on)}
                      aria-pressed={on}
                      onClick={() => {
                        const next = toggle(settings.groupIds, yearGroups.map((x) => x.id), g.id);
                        if (next) save({ settings: { ...settings, groupIds: next } });
                      }}
                    >
                      {on && <Check className="h-3 w-3" strokeWidth={2.6} />}
                      {g.name}
                    </button>
                  );
                })}
              </div>
            </div>
            <label className="flex cursor-pointer items-start gap-2.5 text-sm">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 accent-[#1C1917]"
                checked={settings.completeOnly}
                onChange={(e) => save({ settings: { ...settings, completeOnly: e.target.checked } })}
              />
              <span>
                <span className="font-medium text-ink">Show a test only after all its marks are entered</span>
                <span className="block text-[13px] text-ink-muted">Recommended — ranks won’t change while you’re still entering marks.</span>
              </span>
            </label>
            <label className="flex cursor-pointer items-start gap-2.5 text-sm">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 accent-[#1C1917]"
                checked={settings.showPhotos !== false}
                onChange={(e) => save({ settings: { ...settings, showPhotos: e.target.checked } })}
              />
              <span>
                <span className="font-medium text-ink">Show student photos</span>
                <span className="block text-[13px] text-ink-muted">Only to parents with that batch’s exam password. Turn off if parents haven’t agreed to share photos.</span>
              </span>
            </label>
          </div>
        </section>
      )}

      {page && <ExamCodes link={page.domain ? `https://${page.domain}` : url} />}

      <section className="mt-4 rounded-[28px] bg-cream-soft p-4 ring-1 ring-ink/[0.06] sm:p-6">
        <p className="mb-4 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">Preview — what parents see after entering their codes (here: every batch)</p>
        <div className="mx-auto max-w-3xl">
          <ResultsExplorer view={view} />
        </div>
      </section>
    </div>
  );
}

function CopyButton({ url }: { url: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      className="btn-ghost btn-sm"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(url);
          setDone(true);
          setTimeout(() => setDone(false), 1800);
        } catch {
          window.prompt('Copy this link', url);
        }
      }}
    >
      {done ? <Check className="h-4 w-4" strokeWidth={2.2} /> : <Copy className="h-4 w-4" strokeWidth={1.8} />}
      {done ? 'Copied' : 'Copy link'}
    </button>
  );
}
