'use client';

import { ClipboardPen, GraduationCap, Sparkles, UserPlus } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ChartLegend, LineChart } from '@/components/charts/LineChart';
import { useUI } from '@/components/layout/ui-context';
import {
  Avatar,
  CardHeader,
  Delta,
  EmptyState,
  PageHeader,
  ProgressBar,
  ScoreText,
  Segmented,
  StatCard,
  StatusPill,
  TextLink,
} from '@/components/ui/primitives';
import { averageOf, examStats, hasResults, needsMarks, rankStudents } from '@/lib/analytics';
import { daysBetween, firstName, formatDate, formatShortDate, greeting, photoUrl, plural, relativeDay, todayISO } from '@/lib/format';
import { useStore } from '@/lib/store';
import { useTerms } from '@/lib/terms';
import { GetAppCard } from '@/components/billing/TrialBanner';
import { words } from '@/lib/region';

export function DashboardView() {
  const store = useStore();
  const terms = useTerms();
  const { center, classes, batches, students, exams, markIndex, summaries, activeGroups, studentById, classNames, statusOf, progress } = store;
  const { openStudentForm, openExamForm } = useUI();
  const today = todayISO();
  const active = students.filter((s) => s.status === 'active');

  // "completed" here means has results (fully or partly entered) — those feed every average.
  const completed = useMemo(() => exams.filter((e) => hasResults(statusOf(e.id))), [exams, statusOf]);
  const pending = exams.filter((e) => needsMarks(statusOf(e.id)));
  const upcoming = exams.filter((e) => statusOf(e.id) === 'upcoming');

  const stats = useMemo(
    () => new Map(completed.map((e) => [e.id, examStats(e, markIndex, students, center)])),
    [completed, markIndex, students, center],
  );

  // Every scored result this year — the base for the center average and pass rate.
  const allPercents = completed.flatMap((e) => stats.get(e.id)!.results.map((r) => r.percent));
  const centerAvg = averageOf(allPercents);
  const passRate = allPercents.length
    ? Math.round((allPercents.filter((p) => p >= center.passPercent).length / allPercents.length) * 1000) / 10
    : null;
  const last30 = completed.filter((e) => daysBetween(e.date, today) <= 30);
  const before = completed.filter((e) => daysBetween(e.date, today) > 30);
  const recentAvg = averageOf(last30.flatMap((e) => stats.get(e.id)!.results.map((r) => r.percent)));
  const beforeAvg = averageOf(before.flatMap((e) => stats.get(e.id)!.results.map((r) => r.percent)));
  const avgDelta = recentAvg !== null && beforeAvg !== null ? Math.round((recentAvg - beforeAvg) * 10) / 10 : null;

  const classWithExams = classes.filter((c) => completed.some((e) => e.classId === c.id));
  // Default to the class with the most results, so the chart has the most to show.
  const busiest = [...classWithExams].sort(
    (a, b) => completed.filter((e) => e.classId === b.id).length - completed.filter((e) => e.classId === a.id).length,
  )[0];
  const [trendClass, setTrendClass] = useState<string>('');
  const selectedClass = classWithExams.find((c) => c.id === trendClass)?.id ?? busiest?.id ?? '';
  const trendExams = completed.filter((e) => e.classId === selectedClass);

  const ranked = rankStudents(active, summaries);
  const attention = active
    .map((s) => ({ s, sum: summaries.get(s.id)! }))
    .filter(
      ({ sum }) =>
        sum.average !== null && (sum.average < center.attentionPercent || (sum.change !== null && sum.change <= -8)),
    )
    .sort((a, b) => (a.sum.average ?? 0) - (b.sum.average ?? 0))
    .slice(0, 5);
  const improved = active
    .map((s) => ({ s, sum: summaries.get(s.id)! }))
    .filter(({ sum }) => sum.change !== null && sum.change > 0)
    .sort((a, b) => (b.sum.change ?? 0) - (a.sum.change ?? 0))
    .slice(0, 5);

  const name = center.directorName ? firstName(center.directorName) : '';
  const isEmpty = classes.length === 0 || students.length === 0;

  return (
    <div>
      <PageHeader
        title={
          <>
            {greeting()}
            {name ? ', ' : ''}
            {name && <span className="text-green">{name}</span>}
          </>
        }
        description={`${center.name} · ${formatDate(today, { weekday: true })}`}
        actions={
          <>
            <button className="btn-ghost btn-sm" onClick={() => openStudentForm()}>
              <UserPlus className="h-4 w-4" strokeWidth={1.8} />
              <span className="sm:hidden">Student</span>
              <span className="hidden sm:inline">Add student</span>
            </button>
            <button className="btn-ghost btn-sm" onClick={() => openExamForm()}>
              <GraduationCap className="h-4 w-4" strokeWidth={1.8} />
              <span className="sm:hidden">Exam</span>
              <span className="hidden sm:inline">Schedule exam</span>
            </button>
            <Link href="/marks" className="btn-primary btn-sm">
              <ClipboardPen className="h-4 w-4" strokeWidth={1.8} />
              <span className="sm:hidden">{words().marks}</span>
              <span className="hidden sm:inline">Enter marks</span>
            </Link>
          </>
        }
      />

      {isEmpty && <Onboarding />}

      {pending.length > 0 && (
        <section className="mb-5 flex flex-col gap-4 rounded-2xl border border-brand/15 bg-brand/[0.06] p-5 text-ink sm:mb-6 sm:flex-row sm:items-center sm:justify-between sm:rounded-3xl sm:p-6">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-bold tracking-tight sm:text-xl">
              {pending.length === 1 ? '1 exam needs' : `${pending.length} exams need`} marks
            </h2>
            <p className="mt-1 truncate text-[13px] text-ink-muted">
              {pending
                .slice(0, 3)
                .map((e) => {
                  const p = progress.get(e.id);
                  const extra = p && p.status === 'partial' ? `, ${p.entered}/${p.roster} in` : '';
                  return `${e.name} (${classNames.get(e.classId)}${extra})`;
                })
                .join(' · ')}
            </p>
          </div>
          <div className="flex shrink-0 gap-2">
            <Link href={`/marks?exam=${pending[0].id}`} className="btn-primary btn-sm">
              Enter marks
            </Link>
            <Link href="/exams?status=pending" className="btn-ghost btn-sm">
              See all
            </Link>
          </div>
        </section>
      )}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard
          label="Active students"
          value={active.length}
          sub={`${plural(batches.length, 'batch', 'batches')} · ${plural(classes.length, terms.level, terms.levels)}`}
          href="/students"
        />
        <StatCard label="Exams with results" value={`${completed.length}/${exams.length}`} sub={`${upcoming.length} upcoming`} href="/exams" />
        <StatCard
          label="Center average"
          value={centerAvg === null ? '—' : `${centerAvg}%`}
          delta={avgDelta}
          sub={avgDelta !== null ? 'Last 30 days vs earlier' : `${allPercents.length} results`}
          href="/performance"
        />
        <StatCard
          label="Pass rate"
          value={passRate === null ? '—' : `${passRate}%`}
          sub={`Pass mark ${center.passPercent}%`}
          href="/performance"
        />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        <section className="card card-pad md:col-span-2">
          <CardHeader
            title={`${terms.Level} average by exam`}
            sub={trendExams.length ? `${trendExams.length} completed exams this year` : 'No completed exams yet'}
          />
          {classWithExams.length > 1 && (
            <div className="mt-3">
              <Segmented
                id="trend-class"
                size="sm"
                value={selectedClass}
                onChange={setTrendClass}
                options={classWithExams.map((c) => ({ value: c.id, label: c.name }))}
              />
            </div>
          )}
          <div className="mt-4">
            {trendExams.length ? (
              <>
                <LineChart
                  labels={trendExams.map((e) => formatShortDate(e.date))}
                  details={trendExams.map((e) => e.name)}
                  series={[
                    { id: 'avg', label: `${terms.Level} average`, tone: 'ink', values: trendExams.map((e) => stats.get(e.id)!.average) },
                    { id: 'top', label: 'Highest', tone: 'context', values: trendExams.map((e) => stats.get(e.id)!.highest) },
                  ]}
                  reference={{ value: center.passPercent, label: 'Pass' }}
                />
                <div className="mt-2">
                  <ChartLegend
                    items={[
                      { label: `${terms.Level} average`, tone: 'ink' },
                      { label: 'Highest score', tone: 'context' },
                    ]}
                  />
                </div>
              </>
            ) : (
              <EmptyState icon={Sparkles} title="Your trend appears here" description="Enter marks for an exam and this chart fills in." />
            )}
          </div>
        </section>

        <section className="card card-pad md:col-span-2 xl:col-span-1">
          <CardHeader title="Exam plan" sub={`Done vs planned, ${center.activeYear}`} action={<TextLink href="/settings#groups">Edit</TextLink>} />
          <div className="mt-5 space-y-5">
            {activeGroups.length === 0 && <p className="text-sm text-ink-muted">No exam types yet.</p>}
            {activeGroups.map((g) => {
              // Plans are per class, so count distinct classes this group is used in.
              const inGroup = exams.filter((e) => e.groupId === g.id);
              const classCount = Math.max(1, new Set(inGroup.map((e) => e.classId)).size);
              const done = inGroup.filter((e) => hasResults(statusOf(e.id))).length;
              const planned = g.targetCount * classCount;
              const avg = averageOf(inGroup.filter((e) => stats.has(e.id)).map((e) => stats.get(e.id)!.average));
              return (
                <div key={g.id}>
                  <div className="mb-1.5 flex items-baseline justify-between gap-2">
                    <span className="text-sm font-semibold text-ink">{g.name}</span>
                    <span className="num text-[13px] text-ink-muted">
                      <span className="font-semibold text-ink">{done}</span> / {planned}
                    </span>
                  </div>
                  <ProgressBar value={done} max={planned} />
                  <div className="mt-1.5 flex justify-between text-[12px] text-ink-muted">
                    <span>{g.description || g.code}</span>
                    <span className="num">{avg === null ? 'No results' : `Avg ${avg}%`}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        <section className="card card-pad">
          <CardHeader title="Needs attention" sub={`Below ${center.attentionPercent}% or dropping`} action={<TextLink href="/insights?tab=weak">All</TextLink>} />
          <ul className="mt-3 divide-y divide-ink/[0.06]">
            {attention.length === 0 && <li className="py-6 text-center text-sm text-ink-muted">Nobody flagged right now.</li>}
            {attention.map(({ s, sum }) => (
              <li key={s.id}>
                <Link href={`/students/${s.id}`} className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-2.5 hover:bg-cream-soft">
                  <Avatar name={s.name} size="sm" photo={photoUrl(s)} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-ink">{s.name}</span>
                    <span className="block text-[12px] text-ink-muted">{classNames.get(s.classId)}</span>
                  </span>
                  <span className="text-right">
                    <ScoreText value={sum.average} pass={center.attentionPercent} className="block text-sm" />
                    {sum.change !== null && sum.change < 0 && <Delta value={sum.change} />}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section className="card card-pad">
          <CardHeader title="Most improved" sub="Last 3 exams vs the 3 before" />
          <ul className="mt-3 divide-y divide-ink/[0.06]">
            {improved.length === 0 && <li className="py-6 text-center text-sm text-ink-muted">Needs 4+ exams per student.</li>}
            {improved.map(({ s, sum }) => (
              <li key={s.id}>
                <Link href={`/students/${s.id}`} className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-2.5 hover:bg-cream-soft">
                  <Avatar name={s.name} size="sm" photo={photoUrl(s)} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-ink">{s.name}</span>
                    <span className="block text-[12px] text-ink-muted">
                      {classNames.get(s.classId)} · now {sum.recent}%
                    </span>
                  </span>
                  <Delta value={sum.change!} />
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section className="card card-pad md:col-span-2 xl:col-span-1">
          <CardHeader title="Top performers" sub="Year average, all classes" action={<TextLink href="/insights?tab=top">Leaderboard</TextLink>} />
          <ul className="mt-3 divide-y divide-ink/[0.06]">
            {ranked.length === 0 && <li className="py-6 text-center text-sm text-ink-muted">No results yet.</li>}
            {ranked.slice(0, 5).map(({ student: s, summary, rank }) => (
              <li key={s.id}>
                <Link href={`/students/${s.id}`} className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-2.5 hover:bg-cream-soft">
                  <span className="step-dot">{rank}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-ink">{s.name}</span>
                    <span className="block text-[12px] text-ink-muted">
                      {classNames.get(s.classId)} · {plural(summary.attempted, 'exam')}
                    </span>
                  </span>
                  <span className="num text-sm font-semibold">{summary.average}%</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="card card-pad">
          <CardHeader title="Coming up" sub="Next scheduled exams" action={<TextLink href="/exams?status=upcoming">All</TextLink>} />
          <ul className="mt-3 divide-y divide-ink/[0.06]">
            {upcoming.length === 0 && <li className="py-6 text-center text-sm text-ink-muted">Nothing scheduled.</li>}
            {upcoming.slice(0, 5).map((e) => (
              <li key={e.id}>
                <Link href={`/exams/${e.id}`} className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-2.5 hover:bg-cream-soft">
                  <span className="flex w-12 shrink-0 flex-col items-center rounded-xl border border-ink/10 py-1">
                    <span className="num font-display text-base font-bold leading-none">{e.date.slice(8)}</span>
                    <span className="mt-0.5 text-[10px] uppercase tracking-wide text-ink-muted">{formatShortDate(e.date).split(' ')[1]}</span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-ink">{e.name}</span>
                    <span className="block text-[12px] text-ink-muted">
                      {classNames.get(e.classId)} · {e.maxMarks} marks
                    </span>
                  </span>
                  <span className="shrink-0 text-[12px] font-medium text-ink-muted">{relativeDay(e.date, today)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section className="card card-pad">
          <CardHeader title="Latest results" sub="Most recent completed exams" action={<TextLink href="/exams?status=completed">All</TextLink>} />
          <ul className="mt-3 divide-y divide-ink/[0.06]">
            {completed.length === 0 && <li className="py-6 text-center text-sm text-ink-muted">No results yet.</li>}
            {[...completed]
              .reverse()
              .slice(0, 5)
              .map((e) => {
                const st = stats.get(e.id)!;
                const top = st.results[0] ? studentById.get(st.results[0].studentId) : undefined;
                return (
                  <li key={e.id}>
                    <Link href={`/exams/${e.id}`} className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-2.5 hover:bg-cream-soft">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-ink">{e.name}</span>
                        <span className="block truncate text-[12px] text-ink-muted">
                          {classNames.get(e.classId)} · {formatShortDate(e.date)}
                          {top ? ` · Top: ${top.name}` : ''}
                        </span>
                      </span>
                      <span className="text-right">
                        <span className="num block text-sm font-semibold">{st.average}%</span>
                        <span className="num block text-[11px] text-ink-muted">{st.passRate}% passed</span>
                      </span>
                    </Link>
                  </li>
                );
              })}
          </ul>
        </section>
      </div>
      {pending.length === 0 && completed.length > 0 && (
        <p className="mt-6 flex items-center justify-center gap-1.5 text-[13px] text-ink-muted">
          <StatusPill status="completed" /> Every exam held so far has its marks in.
        </p>
      )}
      <GetAppCard />
    </div>
  );
}

function Onboarding() {
  const { classes, batches, students, exams, markIndex } = useStore();
  const terms = useTerms();
  const { openStudentForm, openExamForm } = useUI();
  const steps = [
    { done: classes.length > 0 && batches.length > 0, title: classes.length ? 'Create your first batch' : `Add a ${terms.level} and batch`, action: <Link href="/batches" className="btn-ghost btn-sm">Open</Link> },
    { done: students.length > 0, title: 'Add your students', action: <button className="btn-ghost btn-sm" onClick={() => openStudentForm()}>Add</button> },
    { done: exams.length > 0, title: 'Schedule an exam', action: <button className="btn-ghost btn-sm" onClick={() => openExamForm()}>Schedule</button> },
    { done: exams.some((e) => markIndex.has(e.id)), title: 'Enter marks', action: <Link href="/marks" className="btn-ghost btn-sm">Open</Link> },
  ];
  return (
    <section className="card card-pad mb-5">
      <CardHeader title="Set up your center" sub="Four steps and your dashboard fills itself." />
      <ol className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 2xl:grid-cols-4">
        {steps.map((s, i) => (
          <li key={s.title} className="flex items-center gap-3 rounded-2xl border border-ink/10 p-3">
            <span className={s.done ? 'step-dot bg-green' : 'step-dot'}>{s.done ? '✓' : i + 1}</span>
            <span className={`flex-1 text-sm font-medium ${s.done ? 'text-ink-muted line-through' : 'text-ink'}`}>{s.title}</span>
            {!s.done && s.action}
          </li>
        ))}
      </ol>
    </section>
  );
}
