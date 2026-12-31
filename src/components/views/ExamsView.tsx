'use client';

import { GraduationCap, Plus, Search, SlidersHorizontal } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { useUI } from '@/components/layout/ui-context';
import { EmptyState, PageHeader, ScoreText, Segmented, StatusPill } from '@/components/ui/primitives';
import { examStats, hasResults, needsMarks } from '@/lib/analytics';
import { formatShortDate, relativeDay, todayISO } from '@/lib/format';
import { useStore } from '@/lib/store';
import { useTerms } from '@/lib/terms';
import type { ExamStatus } from '@/lib/types';

/** "pending" covers both not-started and half-entered exams: anything that still needs marks. */
type StatusFilter = 'all' | 'upcoming' | 'pending' | 'completed';

function matches(filter: StatusFilter, s: ExamStatus) {
  if (filter === 'all') return true;
  if (filter === 'pending') return needsMarks(s);
  return s === filter;
}

export function ExamsView() {
  const router = useRouter();
  const params = useSearchParams();
  const { exams, groups, classes, students, markIndex, center, classNames, subjectById, groupById, progress } = useStore();
  const terms = useTerms();
  const { openExamForm } = useUI();
  const today = todayISO();
  const initial = params.get('status');
  const [status, setStatus] = useState<StatusFilter>(
    initial === 'upcoming' || initial === 'pending' || initial === 'completed' ? initial : 'all',
  );
  const [groupId, setGroupId] = useState('all');
  const [classId, setClassId] = useState('');
  const [q, setQ] = useState('');

  const usedGroups = groups.filter((g) => g.status === 'active' || exams.some((e) => e.groupId === g.id));

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    return exams
      .map((e) => ({ e, p: progress.get(e.id)!, status: progress.get(e.id)!.status }))
      .filter(
        ({ e, status: s }) =>
          matches(status, s) &&
          (groupId === 'all' || e.groupId === groupId) &&
          (!classId || e.classId === classId) &&
          (!term || e.name.toLowerCase().includes(term) || e.syllabus.toLowerCase().includes(term)),
      )
      // Work first: pending marks, then upcoming (soonest first), then completed (newest first).
      .sort((a, b) => {
        const rank: Record<ExamStatus, number> = { partial: 0, pending: 1, upcoming: 2, completed: 3 };
        if (a.status !== b.status) return rank[a.status] - rank[b.status];
        return a.status === 'completed' ? b.e.date.localeCompare(a.e.date) : a.e.date.localeCompare(b.e.date);
      })
      .map((r) => ({
        ...r,
        stats: hasResults(r.status) ? examStats(r.e, markIndex, students, center) : null,
        roster: r.p.roster,
      }));
  }, [exams, progress, status, groupId, classId, q, students, center, markIndex]);

  const counts = useMemo(() => {
    const c = { all: exams.length, upcoming: 0, pending: 0, completed: 0 };
    exams.forEach((e) => {
      const s = progress.get(e.id)!.status;
      if (needsMarks(s)) c.pending++;
      else c[s as 'upcoming' | 'completed']++;
    });
    return c;
  }, [exams, progress]);

  return (
    <div>
      <PageHeader
        title="Exams"
        description={`${counts.completed} completed · ${counts.pending} need marks · ${counts.upcoming} upcoming · ${center.activeYear}`}
        actions={
          <>
            <Link href="/settings#groups" className="btn-ghost btn-sm">
              <SlidersHorizontal className="h-4 w-4" strokeWidth={1.8} />
              Groups
            </Link>
            <button className="btn-primary btn-sm" onClick={() => openExamForm()}>
              <Plus className="h-4 w-4" strokeWidth={2} />
              Schedule exam
            </button>
          </>
        }
      />

      <div className="mb-3 flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
        <div className="-mx-1 overflow-x-auto px-1 pb-0.5">
        <Segmented
          id="exam-status"
          value={status}
          onChange={setStatus}
          options={[
            { value: 'all', label: `All ${counts.all}` },
            { value: 'upcoming', label: `Upcoming ${counts.upcoming}` },
            { value: 'pending', label: `Needs marks ${counts.pending}` },
            { value: 'completed', label: `Completed ${counts.completed}` },
          ]}
        />
        </div>
        <div className="flex flex-wrap gap-2 sm:flex-nowrap">
          <div className="relative w-full sm:w-auto sm:flex-1 lg:w-56 lg:flex-none">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" strokeWidth={1.8} />
            <input className="input rounded-full py-2 pl-9 text-[13px]" placeholder="Search exams" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <select className="select min-w-0 flex-1 rounded-full py-2 text-[13px] sm:w-32 sm:flex-none" value={groupId} onChange={(e) => setGroupId(e.target.value)} aria-label="Group">
            <option value="all">All exam types</option>
            {usedGroups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
          <select className="select min-w-0 flex-1 rounded-full py-2 text-[13px] sm:w-32 sm:flex-none" value={classId} onChange={(e) => setClassId(e.target.value)} aria-label={terms.Level}>
            <option value="">All {terms.levels}</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="card overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState
            icon={GraduationCap}
            title={exams.length ? 'No exams match' : 'No exams this year'}
            description={exams.length ? 'Try another filter.' : 'Schedule your first exam to start collecting marks.'}
            action={!exams.length && <button className="btn-primary btn-sm" onClick={() => openExamForm()}>Schedule exam</button>}
          />
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="table-base">
                <thead>
                  <tr>
                    <th>Exam</th>
                    <th>Group</th>
                    <th>{terms.Level}</th>
                    <th>Date</th>
                    <th>Status</th>
                    <th className="text-right">Sat</th>
                    <th className="text-right">Average</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {rows.map(({ e, p, status: s, stats, roster }) => (
                    <tr key={e.id} className="table-row-link" onClick={() => router.push(`/exams/${e.id}`)}>
                      <td className="max-w-[320px]">
                        <Link href={`/exams/${e.id}`} onClick={(ev) => ev.stopPropagation()} className="block truncate font-medium text-ink hover:underline">
                          {e.name}
                        </Link>
                        <span className="block truncate text-[12px] text-ink-muted">
                          {subjectById.get(e.subjectId)?.name} · {e.maxMarks} marks
                        </span>
                      </td>
                      <td className="text-ink-soft">{groupById.get(e.groupId)?.name ?? '—'}</td>
                      <td className="whitespace-nowrap text-ink-soft">{classNames.get(e.classId)}</td>
                      <td className="whitespace-nowrap text-ink-soft">{s === 'upcoming' ? relativeDay(e.date, today) : formatShortDate(e.date)}</td>
                      <td>
                        <StatusPill status={s} progress={p} />
                      </td>
                      <td className="num text-right text-ink-soft">{stats ? `${stats.present}/${roster}` : '—'}</td>
                      <td className="text-right">{stats ? <ScoreText value={stats.average} pass={center.passPercent} /> : <span className="text-ink-faint">—</span>}</td>
                      <td className="text-right">
                        {s !== 'upcoming' && (
                          <Link
                            href={`/marks?exam=${e.id}`}
                            onClick={(ev) => ev.stopPropagation()}
                            className={needsMarks(s) ? 'btn-primary btn-sm' : 'btn-ghost btn-sm'}
                          >
                            {s === 'pending' ? 'Enter marks' : s === 'partial' ? 'Finish marks' : 'Edit marks'}
                          </Link>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="divide-y divide-ink/[0.06] md:hidden">
              {rows.map(({ e, p, status: s, stats }) => (
                <li key={e.id}>
                  <Link href={`/exams/${e.id}`} className="block px-3.5 py-3 active:bg-cream-soft">
                    <div className="flex items-start justify-between gap-3">
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium text-ink">{e.name}</span>
                        <span className="block truncate text-[12px] text-ink-muted">
                          {classNames.get(e.classId)} · {s === 'upcoming' ? relativeDay(e.date, today) : formatShortDate(e.date)}
                        </span>
                      </span>
                      {s === 'completed' && stats ? (
                        <ScoreText value={stats.average} pass={center.passPercent} className="text-sm" />
                      ) : (
                        <StatusPill status={s} progress={p} />
                      )}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}
