'use client';

import { Download, LineChart as LineIcon } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { BarList, ColumnChart } from '@/components/charts/ColumnChart';
import { LineChart } from '@/components/charts/LineChart';
import { CardHeader, Delta, EmptyState, PageHeader, ScoreText, Segmented, StatCard } from '@/components/ui/primitives';
import { averageOf, examStats, hasResults, rankStudents, studentSummary } from '@/lib/analytics';
import { csvEscape, gradeBucket, gradeList, downloadFile, formatShortDate, gradeFor, slugify, plural } from '@/lib/format';
import { useStore } from '@/lib/store';
import { useTerms } from '@/lib/terms';

export function PerformanceView() {
  const router = useRouter();
  const { classes, batches, students, exams, activeGroups, groups, markIndex, center, batchById, classNames, statusOf } = useStore();
  const terms = useTerms();
  const withResults = classes.filter((c) => exams.some((e) => e.classId === c.id && markIndex.has(e.id)));
  const [classId, setClassId] = useState('');
  const [batchId, setBatchId] = useState('');
  const [groupId, setGroupId] = useState('');
  const completedCount = (id: string) => exams.filter((e) => e.classId === id && markIndex.has(e.id)).length;
  const busiest = [...withResults].sort((a, b) => completedCount(b.id) - completedCount(a.id))[0];
  const cls = withResults.find((c) => c.id === classId) ?? busiest;

  const view = useMemo(() => {
    if (!cls) return null;
    const classExams = exams.filter(
      (e) => e.classId === cls.id && hasResults(statusOf(e.id)) && (!groupId || e.groupId === groupId),
    );
    const cohort = students.filter((s) => s.classId === cls.id && s.status === 'active' && (!batchId || s.batchId === batchId));
    const summaries = new Map(cohort.map((s) => [s.id, studentSummary(s.id, classExams, markIndex)]));
    const ranked = rankStudents(cohort, summaries);
    const cohortIds = new Set(cohort.map((s) => s.id));
    const perExam = classExams.map((e) => {
      const st = examStats(e, markIndex, students, center);
      const mine = st.results.filter((r) => cohortIds.has(r.studentId)).map((r) => r.percent);
      return { e, avg: averageOf(mine), passRate: mine.length ? (mine.filter((p) => p >= center.passPercent).length / mine.length) * 100 : null };
    });
    const allScores = classExams.flatMap((e) =>
      Array.from(markIndex.get(e.id)?.values() ?? [])
        .filter((m) => cohortIds.has(m.studentId) && !m.absent && m.marks !== null)
        .map((m) => ((m.marks as number) / e.maxMarks) * 100),
    );
    const avgs = ranked.map((r) => r.summary.average as number);
    const gradeCounts = gradeList().map((g) => ({
      label: g,
      value: avgs.filter((a) => gradeBucket(a, center.gradingScale) === g).length,
    }));
    const byGroup = groups
      .filter((g) => classExams.some((e) => e.groupId === g.id))
      .map((g) => ({
        label: g.name,
        sub: plural(classExams.filter((e) => e.groupId === g.id).length, 'exam'),
        value: averageOf(perExam.filter((p) => p.e.groupId === g.id).map((p) => p.avg)),
      }));
    const byBatch = batches
      .filter((b) => b.classId === cls.id)
      .map((b) => ({
        label: b.name,
        sub: `${students.filter((s) => s.batchId === b.id && s.status === 'active').length} students`,
        value: averageOf(students.filter((s) => s.batchId === b.id && s.status === 'active').map((s) => summaries.get(s.id)?.average ?? studentSummary(s.id, classExams, markIndex).average)),
      }));
    return {
      classExams,
      ranked,
      perExam,
      average: averageOf(allScores),
      passRate: allScores.length ? Math.round((allScores.filter((p) => p >= center.passPercent).length / allScores.length) * 1000) / 10 : null,
      gradeCounts,
      byGroup,
      byBatch,
    };
  }, [cls, exams, markIndex, groupId, students, batchId, center, groups, batches, statusOf]);

  if (!cls || !view) {
    return (
      <div>
        <PageHeader title="Performance" />
        <div className="card">
          <EmptyState icon={LineIcon} title="No results yet" description={`Once marks are entered, ${terms.level} analytics and rankings appear here.`} />
        </div>
      </div>
    );
  }

  const top = view.ranked[0];

  function exportCsv() {
    if (!view) return;
    const header = ['Rank', 'Student ID', 'Name', 'Batch', 'Exams', 'Average %', 'Highest %', 'Change (pts)'];
    const lines = view.ranked.map((r) =>
      [r.rank, r.student.code, r.student.name, batchById.get(r.student.batchId)?.name, r.summary.attempted, r.summary.average, r.summary.highest, r.summary.change ?? '']
        .map(csvEscape)
        .join(','),
    );
    downloadFile(`${slugify(cls!.name)}-rankings.csv`, [header.join(','), ...lines].join('\n'));
  }

  return (
    <div>
      <PageHeader
        title="Performance"
        description={`${cls.name} · ${view.classExams.length} completed exams · ${center.activeYear}`}
        actions={
          <button className="btn-ghost btn-sm" onClick={exportCsv} disabled={!view.ranked.length}>
            <Download className="h-4 w-4" strokeWidth={1.8} />
            Rankings CSV
          </button>
        }
      />

      <div className="mb-4 flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
        <Segmented
          id="perf-class"
          value={cls.id}
          onChange={(v) => {
            setClassId(v);
            setBatchId('');
          }}
          options={withResults.map((c) => ({ value: c.id, label: c.name }))}
        />
        <div className="flex gap-2">
          <select className="select w-40 rounded-full py-2 text-[13px]" value={batchId} onChange={(e) => setBatchId(e.target.value)} aria-label="Batch">
            <option value="">All batches</option>
            {batches
              .filter((b) => b.classId === cls.id)
              .map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
          </select>
          <select className="select w-40 rounded-full py-2 text-[13px]" value={groupId} onChange={(e) => setGroupId(e.target.value)} aria-label="Exam type">
            <option value="">All exam types</option>
            {activeGroups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard label="Average score" value={view.average === null ? '—' : `${view.average}%`} sub="Every result in view" />
        <StatCard label="Pass rate" value={view.passRate === null ? '—' : `${view.passRate}%`} sub={`Pass mark ${center.passPercent}%`} />
        <StatCard label="Top student" value={top ? `${top.summary.average}%` : '—'} sub={top ? top.student.name : 'No results'} />
        <StatCard label="Students ranked" value={view.ranked.length} sub={batchId ? batchById.get(batchId)?.name : 'All batches'} />
      </div>

      <section className="card card-pad mt-4">
        <CardHeader title="Average by exam" sub={batchId ? `${batchById.get(batchId)?.name} batch` : `${cls.name}, all batches`} />
        <div className="mt-4">
          {view.perExam.length ? (
            <LineChart
              labels={view.perExam.map((p) => formatShortDate(p.e.date))}
              details={view.perExam.map((p) => p.e.name)}
              series={[{ id: 'avg', label: 'Average', tone: 'ink', values: view.perExam.map((p) => p.avg) }]}
              reference={{ value: center.passPercent, label: 'Pass' }}
            />
          ) : (
            <p className="py-10 text-center text-sm text-ink-muted">No completed exams for this filter.</p>
          )}
        </div>
      </section>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <section className="card card-pad">
          <CardHeader title="Students by average grade" />
          <div className="mt-5">
            <ColumnChart data={view.gradeCounts.map((g) => ({ ...g, detail: `${g.value} students average ${g.label}` }))} />
          </div>
        </section>
        <section className="card card-pad">
          <CardHeader title="By exam type" />
          <div className="mt-5">{view.byGroup.length ? <BarList rows={view.byGroup} /> : <p className="text-sm text-ink-muted">No data.</p>}</div>
        </section>
        <section className="card card-pad">
          <CardHeader title="By batch" />
          <div className="mt-5">
            <BarList rows={view.byBatch} marker={{ value: center.passPercent, label: 'Pass mark' }} />
          </div>
        </section>
      </div>

      <section className="card mt-4 overflow-hidden">
        <div className="card-pad pb-0 sm:pb-0">
          <CardHeader title="Rankings" sub="By average across the exams in view" />
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="table-base">
            <thead>
              <tr>
                <th className="w-14">Rank</th>
                <th>Student</th>
                <th className="hidden sm:table-cell">Batch</th>
                <th className="hidden text-right sm:table-cell">Exams</th>
                <th className="text-right">Average</th>
                <th className="hidden text-right md:table-cell">Highest</th>
                <th className="text-right">Trend</th>
              </tr>
            </thead>
            <tbody>
              {view.ranked.map(({ student: s, summary, rank }) => (
                <tr key={s.id} className="table-row-link" onClick={() => router.push(`/students/${s.id}`)}>
                  <td>{rank <= 3 ? <span className="step-dot">{rank}</span> : <span className="num pl-2 text-ink-muted">{rank}</span>}</td>
                  <td>
                    <Link href={`/students/${s.id}`} onClick={(ev) => ev.stopPropagation()} className="block font-medium text-ink hover:underline">
                      {s.name}
                    </Link>
                    <span className="num block text-[12px] text-ink-muted">{s.code}</span>
                  </td>
                  <td className="hidden text-ink-soft sm:table-cell">{batchById.get(s.batchId)?.name}</td>
                  <td className="num hidden text-right text-ink-soft sm:table-cell">{summary.attempted}</td>
                  <td className="text-right">
                    <ScoreText value={summary.average} pass={center.passPercent} />
                  </td>
                  <td className="num hidden text-right text-ink-soft md:table-cell">{summary.highest}%</td>
                  <td className="text-right">{summary.change !== null ? <Delta value={summary.change} /> : <span className="text-ink-faint">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <p className="mt-3 text-[12px] text-ink-faint">
        Trend compares each student’s last 3 exams with the 3 before. {classNames.get(cls.id)} rankings exclude inactive students.
      </p>
    </div>
  );
}
