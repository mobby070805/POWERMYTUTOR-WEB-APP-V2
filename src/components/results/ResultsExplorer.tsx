import Link from 'next/link';
import { OVERALL, type ExplorerView } from '@/lib/results';
import { CenterHeader } from './CenterHeader';
import { CodeEntry } from './CodeEntry';
import { ResultBoard } from './ResultBoard';

const chip = (on: boolean) =>
  `pill shrink-0 whitespace-nowrap border px-3.5 py-1.5 text-[13px] font-medium transition ${
    on ? 'border-brand bg-brand text-white' : 'border-ink/15 bg-white text-ink-soft hover:border-ink/30'
  }`;

function href(sel: { batch?: string; type?: string; test?: string }) {
  const q = new URLSearchParams();
  if (sel.batch) q.set('batch', sel.batch);
  if (sel.type) q.set('type', sel.type);
  if (sel.test) q.set('test', sel.test);
  const s = q.toString();
  return s ? `?${s}` : '?';
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">{label}</p>
      <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0 [&::-webkit-scrollbar]:hidden">{children}</div>
    </div>
  );
}

/**
 * The one link parents keep. Locked until they enter an exam code; then their batch's opened tests
 * (and its Overall) with the ranked board below. `slug` enables code entry; the center's own preview
 * leaves it out and sees everything.
 */
export function ResultsExplorer({ view, slug }: { view: ExplorerView; slug?: string }) {
  const { selected: s } = view;
  return (
    <div className="space-y-4">
      <CenterHeader center={view.center} title="Exam results" year={view.year} />

      {view.pending.length > 0 && (
        <p className="rounded-2xl bg-white px-4 py-3 text-[13px] text-ink-soft ring-1 ring-ink/[0.06]">
          <span className="font-semibold text-ink">Not ready yet:</span> {view.pending.join(', ')}. Results appear here once your center has entered
          all the marks — please check again later.
        </p>
      )}

      {view.locked ? (
        slug ? <CodeEntry slug={slug} /> : null
      ) : view.batches.length === 0 ? (
        <div className="rounded-3xl bg-white p-10 text-center ring-1 ring-ink/[0.06]">
          <p className="font-display font-bold">No results yet</p>
          <p className="mt-1 text-sm text-ink-muted">Results appear here as soon as an exam’s marks are entered.</p>
        </div>
      ) : (
        <>
          <nav className="space-y-3 rounded-3xl bg-white p-4 ring-1 ring-ink/[0.06]" aria-label="Choose a result">
            {view.batches.length > 1 && (
              <Row label="Batch">
                {view.batches.map((b) => (
                  <Link key={b.id} href={href({ batch: b.id })} className={chip(b.id === s.batchId)} scroll={false}>
                    {b.label}
                  </Link>
                ))}
              </Row>
            )}
            {view.types.length > 1 && (
              <Row label="Exam type">
                {view.types.map((t) => (
                  <Link key={t.id} href={href({ batch: s.batchId, type: t.id })} className={chip(t.id === s.groupId)} scroll={false}>
                    {t.name}
                  </Link>
                ))}
              </Row>
            )}
            <Row label="Test">
              {view.overall && (
                <Link href={href({ batch: s.batchId, type: s.groupId, test: OVERALL })} className={chip(s.test === OVERALL)} scroll={false}>
                  Overall
                </Link>
              )}
              {view.tests.map((t) => (
                <Link key={t.key} href={href({ batch: s.batchId, type: s.groupId, test: t.key })} className={chip(t.key === s.test)} scroll={false}>
                  {t.label}
                </Link>
              ))}
            </Row>
            {slug && (
              <details className="group border-t border-ink/[0.07] pt-4">
                {/* Made prominent so parents easily find where to enter another exam's password. */}
                <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                  <span className="flex items-center gap-2 font-display text-[1.15rem] font-extrabold leading-tight text-danger sm:text-[1.3rem]">
                    <span aria-hidden className="text-[0.8em] text-ink transition-transform group-open:rotate-90">▶</span>
                    Got another exam password?
                  </span>
                  <span className="mt-2.5 ml-6 inline-flex items-center rounded-full bg-danger px-5 py-2 text-[15px] font-semibold text-white shadow-sm transition hover:bg-danger/90 group-open:hidden">
                    Click here and enter password
                  </span>
                </summary>
                <div className="mt-3">
                  <CodeEntry slug={slug} compact />
                </div>
              </details>
            )}
          </nav>

          {view.board && (
            <ResultBoard
              key={`${s.batchId}|${s.groupId}|${s.test}`}
              snap={view.board}
              search
              showCenter={false}
              note={s.test === OVERALL ? 'All tests so far, added together.' : undefined}
              photoUrl={slug ? `/api/results/photo?slug=${encodeURIComponent(slug)}&s={id}&v={v}` : '/api/photos/{id}?v={v}'}
            />
          )}
        </>
      )}
    </div>
  );
}
