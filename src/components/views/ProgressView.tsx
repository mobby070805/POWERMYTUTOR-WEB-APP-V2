'use client';
import { Award, ChevronDown, Search } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { Avatar, EmptyState, PageHeader, StatCard } from '@/components/ui/primitives';
import { wordsFor, type Level } from '@/lib/activities';
import { appApi, useAcademyMode } from '@/lib/appApi';
import { compareRoll, formatShortDate, photoUrl } from '@/lib/format';
import { useStore } from '@/lib/store';
import { localDay } from '@/lib/region';

export interface ProgressData {
  activities: string[];
  labels: Record<string, string>;
  activityOf: Record<string, string>;
  levels: Record<string, Level[]>;
  progress: { studentId: string; activity: string; level: number; skillsDone: string[] }[];
  awards: { id: string; studentId: string; kind: string; title: string; at: string }[];
}

/** One student's place in their batch's level list (same rule as the phone app). */
export function levelOf(d: ProgressData, studentId: string, batchId: string) {
  const key = d.activityOf[batchId] ?? 'tuition';
  const words = wordsFor(key);
  if (words.marks) return null;
  const levels = d.levels[key] ?? [];
  const p = d.progress.find((x) => x.studentId === studentId && x.activity === key);
  const index = p?.level ?? 0;
  const finished = levels.length > 0 && index >= levels.length;
  const current = levels[Math.min(index, Math.max(levels.length - 1, 0))];
  const done = finished ? current?.skills.length ?? 0 : (p?.skillsDone ?? []).filter((id) => current?.skills.some((k) => k.id === id)).length;
  return {
    key,
    label: d.labels[key] ?? '',
    words,
    levels,
    index,
    finished,
    current,
    skillsDone: new Set(p?.skillsDone ?? []),
    done,
    total: current?.skills.length ?? 0,
    badges: d.awards.filter((w) => w.studentId === studentId),
  };
}

type LevelInfo = NonNullable<ReturnType<typeof levelOf>>;

/** The level list with the current level's skills ticked (read-only; teachers tick skills). */
export function LevelLadder({ lv }: { lv: LevelInfo }) {
  return (
    <ol className="space-y-2">
      {lv.levels.map((l, i) => {
        const state = i < lv.index || lv.finished ? 'done' : i === lv.index ? 'now' : 'next';
        return (
          <li key={l.id} className="rounded-xl border border-ink/10 bg-white px-3 py-2">
            <div className="flex items-center justify-between gap-2">
              <span className={`text-[13px] font-semibold ${state === 'next' ? 'text-ink-muted' : 'text-ink'}`}>{l.name}</span>
              <span className="text-[12px] text-ink-muted">{state === 'done' ? 'Completed' : state === 'now' ? 'Current' : ''}</span>
            </div>
            {state === 'now' && l.skills.length > 0 && (
              <ul className="mt-1.5 flex flex-wrap gap-1.5">
                {l.skills.map((k) => (
                  <li key={k.id} className={`rounded-full px-2.5 py-0.5 text-[12px] ${lv.skillsDone.has(k.id) ? 'bg-green/15 text-ink' : 'bg-ink/5 text-ink-muted'}`}>
                    {k.name}
                  </li>
                ))}
              </ul>
            )}
          </li>
        );
      })}
    </ol>
  );
}

let cache: ProgressData | null = null;

export function useProgressData() {
  const [data, setData] = useState<ProgressData | null>(cache);
  const [error, setError] = useState('');
  useEffect(() => {
    appApi<ProgressData>('/api/app/owner/progress')
      .then((d) => {
        cache = d;
        setData(d);
      })
      .catch((e) => setError((e as Error).message));
  }, []);
  return { data, error };
}

/** Admin: every student's level, belt or grade, for academies that don't give marks. */
export function ProgressView() {
  const { students, batches, classNames, batchById } = useStore();
  const mode = useAcademyMode();
  const { data, error } = useProgressData();
  const [batchId, setBatchId] = useState('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const word = mode?.progressWord ?? 'Progress';

  const levelBatches = useMemo(() => (data ? batches.filter((b) => !wordsFor(data.activityOf[b.id] ?? 'tuition').marks) : []), [data, batches]);
  const rows = useMemo(() => {
    if (!data) return [];
    const ids = new Set((batchId ? levelBatches.filter((b) => b.id === batchId) : levelBatches).map((b) => b.id));
    const term = q.trim().toLowerCase();
    return students
      .filter((s) => s.status === 'active' && ids.has(s.batchId))
      .filter((s) => !term || s.name.toLowerCase().includes(term) || s.code.toLowerCase().includes(term))
      .sort((a, b) => (a.batchId === b.batchId ? compareRoll(a.rollNumber, b.rollNumber) : a.batchId.localeCompare(b.batchId)))
      .map((s) => ({ s, lv: levelOf(data, s.id, s.batchId)! }))
      .filter((r) => r.lv);
  }, [data, students, levelBatches, batchId, q]);

  const ready = rows.filter((r) => !r.lv.finished && r.lv.total > 0 && r.lv.done === r.lv.total).length;
  const finished = rows.filter((r) => r.lv.finished).length;
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();
  const ids = new Set(rows.map((r) => r.s.id));
  const badgesMonth = data ? data.awards.filter((a) => ids.has(a.studentId) && a.at >= monthStart).length : 0;

  if (error) return <div className="card card-pad text-sm text-ink-muted">{error}</div>;

  return (
    <div>
      <PageHeader title={word} description={data ? `${rows.length} students` : undefined} />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard label="Students" value={rows.length} sub={`${levelBatches.length} batch${levelBatches.length === 1 ? '' : 'es'}`} />
        <StatCard label="Ready for next level" value={ready} sub="All skills done" />
        <StatCard label="Finished all levels" value={finished} />
        <StatCard label="Badges this month" value={badgesMonth} />
      </div>

      <section className="card mt-4 overflow-hidden">
        <div className="flex flex-col gap-2 border-b border-ink/10 p-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" strokeWidth={1.8} />
            <input className="input rounded-full pl-9" placeholder="Search name or ID" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <select className="select rounded-full py-2 pl-3 pr-7 text-[13px] sm:w-56" value={batchId} onChange={(e) => setBatchId(e.target.value)} aria-label="Batch">
            <option value="">All batches</option>
            {levelBatches.map((b) => (
              <option key={b.id} value={b.id}>
                {classNames.get(b.classId)} · {b.name}
              </option>
            ))}
          </select>
        </div>

        {!data ? (
          <div className="p-6 text-sm text-ink-muted">Loading…</div>
        ) : rows.length === 0 ? (
          <EmptyState icon={Award} title="No students yet" />
        ) : (
          <ul className="divide-y divide-ink/10">
            {rows.map(({ s, lv }) => {
              const isOpen = open === s.id;
              const pct = lv.total ? Math.round((lv.done / lv.total) * 100) : 0;
              return (
                <li key={s.id}>
                  <button type="button" onClick={() => setOpen(isOpen ? null : s.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-cream-soft/50">
                    <Avatar name={s.name} size="sm" photo={photoUrl(s)} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-ink">{s.name}</span>
                      <span className="block truncate text-[12px] text-ink-muted">
                        {classNames.get(s.classId)} · {batchById.get(s.batchId)?.name}
                      </span>
                    </span>
                    <span className="hidden w-40 shrink-0 sm:block">
                      <span className="block truncate text-[13px] font-semibold text-ink">{lv.finished ? 'All done' : lv.current?.name ?? '—'}</span>
                      {!lv.finished && lv.total > 0 && (
                        <span className="mt-1 flex items-center gap-2">
                          <span className="h-1 flex-1 overflow-hidden rounded-full bg-ink/10">
                            <span className="block h-full rounded-full bg-green" style={{ width: `${pct}%` }} />
                          </span>
                          <span className="num text-[12px] text-ink-muted">
                            {lv.done}/{lv.total}
                          </span>
                        </span>
                      )}
                    </span>
                    <span className="num hidden w-16 shrink-0 text-right text-[13px] text-ink-muted md:block">{lv.badges.length ? `${lv.badges.length} badges` : ''}</span>
                    <ChevronDown className={`h-4 w-4 shrink-0 text-ink-faint transition ${isOpen ? 'rotate-180' : ''}`} strokeWidth={1.8} />
                  </button>
                  {isOpen && (
                    <div className="bg-cream-soft/40 px-4 pb-4 pt-1">
                      <div className="mb-2 text-[13px] text-ink-muted sm:hidden">
                        {lv.words.level}: <span className="font-semibold text-ink">{lv.finished ? 'All done' : lv.current?.name ?? '—'}</span>
                        {!lv.finished && lv.total > 0 ? ` · ${lv.done}/${lv.total}` : ''}
                      </div>
                      <LevelLadder lv={lv} />
                      {lv.badges.length > 0 && (
                        <div className="mt-3">
                          <div className="text-[12px] font-semibold uppercase tracking-[0.1em] text-ink-muted">Badges</div>
                          <ul className="mt-1 space-y-0.5 text-[13px] text-ink">
                            {lv.badges.slice(0, 6).map((b) => (
                              <li key={b.id}>
                                {b.title} <span className="text-ink-muted">· {formatShortDate(localDay(b.at))}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                      <Link href={`/students/${s.id}`} className="mt-3 inline-block text-[13px] font-semibold text-ink hover:underline">
                        Open student
                      </Link>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
