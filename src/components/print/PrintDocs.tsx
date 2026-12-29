'use client';

import { ArrowLeft, Printer } from 'lucide-react';
import { CenterLogo } from '@/components/ui/CenterLogo';
import Link from 'next/link';
import { useMemo } from 'react';
import { LineChart } from '@/components/charts/LineChart';
import { averageOf, examRoster, examStats, rankStudents } from '@/lib/analytics';
import { formatDate, formatShortDate, gradeFor, photoUrl, todayISO } from '@/lib/format';
import { US_SCALE_NOTE, isUS, words } from '@/lib/region';
import { APP_NAME } from '@/lib/nav';
import { useStore } from '@/lib/store';
import { useTerms } from '@/lib/terms';
import type { Exam, Student } from '@/lib/types';

export function PrintFrame({ title, back, children }: { title: string; back: string; children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-cream-soft print:bg-white">
      <div className="no-print sticky top-0 z-10 border-b border-ink/10 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[860px] items-center justify-between gap-3 px-4">
          <Link href={back} className="inline-flex items-center gap-1.5 text-[13px] font-medium text-ink-muted hover:text-ink">
            <ArrowLeft className="h-4 w-4" strokeWidth={1.8} />
            Back
          </Link>
          <span className="truncate text-[13px] font-semibold">{title}</span>
          <button className="btn-primary btn-sm" onClick={() => window.print()}>
            <Printer className="h-4 w-4" strokeWidth={1.8} />
            Print / PDF
          </button>
        </div>
      </div>
      <div className="mx-auto max-w-[860px] px-3 py-6 print:max-w-none print:p-0">{children}</div>
    </div>
  );
}

export function Letterhead({ right }: { right: React.ReactNode }) {
  const { center } = useStore();
  return (
    <header className="flex items-start justify-between gap-6 border-b-2 border-ink pb-4">
      <div className="flex min-w-0 items-center gap-4">
        <CenterLogo center={center} size={52} />
        <div className="min-w-0">
          <div className="font-display text-xl font-extrabold tracking-tight">{center.name}</div>
          <div className="mt-0.5 text-[12px] text-ink-muted">
            {[center.address, center.city].filter(Boolean).join(', ')}
            {center.phone && ` · ${center.phone}`}
            {center.email && ` · ${center.email}`}
          </div>
        </div>
      </div>
      <div className="shrink-0 text-right">{right}</div>
    </header>
  );
}

export const sheet = 'mx-auto bg-white p-6 shadow-soft sm:p-10 print:shadow-none print:p-0 break-after-page';

export function ReportCard({ student }: { student: Student }) {
  const { center, summaries, students, markIndex, groups, classNames, batchById, teacherById } = useStore();
  const terms = useTerms();
  const sum = summaries.get(student.id)!;
  const batch = batchById.get(student.batchId);
  const ranking = rankStudents(
    students.filter((s) => s.classId === student.classId && s.status === 'active'),
    summaries,
  );
  const rank = ranking.find((r) => r.student.id === student.id)?.rank;
  const scored = sum.results.filter((r) => r.percent !== null);
  const classAvg = useMemo(
    () => new Map(sum.results.map((r) => [r.exam.id, examStats(r.exam, markIndex, students, center).average])),
    [sum.results, markIndex, students, center],
  );
  const s = center.gradingScale;

  return (
    <article className={sheet}>
      <Letterhead
        right={
          <>
            <div className="eyebrow-text">{center.branding?.reportTitle || 'Progress report'}</div>
            <div className="mt-0.5 text-[13px] font-semibold">Academic year {center.activeYear}</div>
          </>
        }
      />

      <div className="mt-5 flex items-start gap-5">
      {student.photo && (
        // eslint-disable-next-line @next/next/no-img-element -- the student's own photo for the printed card
        <img src={photoUrl(student)} alt="" className="h-24 w-24 shrink-0 rounded-2xl border border-ink/10 object-cover" />
      )}
      <section className="grid flex-1 grid-cols-2 gap-x-8 gap-y-1.5 text-[13px] sm:grid-cols-3">
        {[
          ['Student', student.name],
          ['Student ID', student.code],
          [`${terms.Level} · Batch`, `${classNames.get(student.classId)} · ${batch?.name ?? ''}`],
          ['Roll number', student.rollNumber],
          ['Parent / guardian', student.parentName || '—'],
          [words().classTeacher, teacherById.get(batch?.teacherId ?? '')?.name ?? '—'],
        ].map(([k, v]) => (
          <div key={k}>
            <div className="text-[11px] text-ink-muted">{k}</div>
            <div className="font-semibold text-ink">{v}</div>
          </div>
        ))}
      </section>
      </div>

      <section className="mt-5 grid grid-cols-5 divide-x divide-ink/10 rounded-2xl border border-ink/15">
        {[
          ['Average', sum.average === null ? '—' : `${sum.average}%`],
          ['Grade', sum.average === null ? '—' : gradeFor(sum.average, s)],
          [`${terms.Level} rank`, rank ? `${rank} / ${ranking.length}` : '—'],
          ['Best score', sum.highest === null ? '—' : `${sum.highest}%`],
          ['Attended', `${sum.attempted} / ${sum.results.length}`],
        ].map(([k, v]) => (
          <div key={k} className="px-3 py-3 text-center">
            <div className="text-[11px] text-ink-muted">{k}</div>
            <div className="num font-display text-lg font-bold">{v}</div>
          </div>
        ))}
      </section>

      {scored.length > 1 && (
        <section className="mt-5">
          <h3 className="mb-1 text-[13px] font-semibold">Score by exam</h3>
          <LineChart
            height={170}
            labels={scored.map((r) => formatShortDate(r.exam.date))}
            series={[
              { id: 'me', label: 'Score', tone: 'focus', values: scored.map((r) => r.percent) },
              { id: 'c', label: `${terms.Level} average`, tone: 'context', values: scored.map((r) => classAvg.get(r.exam.id) ?? null) },
            ]}
          />
          <p className="mt-1 text-[11px] text-ink-muted">Solid green: student · dashed grey: {terms.level} average</p>
        </section>
      )}

      <section className="mt-5">
        <h3 className="mb-2 text-[13px] font-semibold">By exam type</h3>
        <table className="w-full text-[12.5px]">
          <thead>
            <tr className="border-b border-ink/15 text-left text-[11px] text-ink-muted">
              <th className="py-1.5 font-medium">Group</th>
              <th className="py-1.5 text-right font-medium">Exams</th>
              <th className="py-1.5 text-right font-medium">Average</th>
              <th className="py-1.5 text-right font-medium">Best</th>
              <th className="py-1.5 text-right font-medium">Grade</th>
            </tr>
          </thead>
          <tbody>
            {groups
              .filter((g) => sum.results.some((r) => r.exam.groupId === g.id))
              .map((g) => {
                const rs = sum.results.filter((r) => r.exam.groupId === g.id);
                const vals = rs.map((r) => r.percent).filter((p): p is number => p !== null);
                const avg = averageOf(vals);
                return (
                  <tr key={g.id} className="border-b border-ink/[0.07]">
                    <td className="py-1.5 font-medium">{g.name}</td>
                    <td className="num py-1.5 text-right">{rs.length}</td>
                    <td className="num py-1.5 text-right font-semibold">{avg === null ? '—' : `${avg}%`}</td>
                    <td className="num py-1.5 text-right">{vals.length ? `${Math.round(Math.max(...vals))}%` : '—'}</td>
                    <td className="py-1.5 text-right font-semibold">{avg === null ? '—' : gradeFor(avg, s)}</td>
                  </tr>
                );
              })}
          </tbody>
        </table>
      </section>

      <section className="mt-5">
        <h3 className="mb-2 text-[13px] font-semibold">Exam-wise results</h3>
        <table className="w-full text-[12px]">
          <thead>
            <tr className="border-b border-ink/15 text-left text-[11px] text-ink-muted">
              <th className="py-1.5 font-medium">Date</th>
              <th className="py-1.5 font-medium">Exam</th>
              <th className="py-1.5 text-right font-medium">Marks</th>
              <th className="py-1.5 text-right font-medium">%</th>
              <th className="py-1.5 text-center font-medium">Grade</th>
              <th className="py-1.5 text-right font-medium">{terms.Level} avg</th>
              <th className="py-1.5 pl-3 font-medium">Remarks</th>
            </tr>
          </thead>
          <tbody>
            {sum.results.map((r) => (
              <tr key={r.exam.id} className="border-b border-ink/[0.07] align-top">
                <td className="whitespace-nowrap py-1.5 text-ink-muted">{formatShortDate(r.exam.date)}</td>
                <td className="py-1.5">{r.exam.name}</td>
                <td className="num whitespace-nowrap py-1.5 text-right">{r.mark.absent ? 'Absent' : `${r.mark.marks}/${r.exam.maxMarks}`}</td>
                <td className="num py-1.5 text-right font-semibold">{r.percent === null ? '—' : Math.round(r.percent)}</td>
                <td className="py-1.5 text-center font-semibold">{r.percent === null ? '—' : gradeFor(r.percent, s)}</td>
                <td className="num py-1.5 text-right text-ink-muted">{classAvg.get(r.exam.id) ?? '—'}</td>
                <td className="py-1.5 pl-3 text-ink-soft">{r.mark.remarks}</td>
              </tr>
            ))}
            {sum.results.length === 0 && (
              <tr>
                <td colSpan={7} className="py-4 text-center text-ink-muted">
                  No exams recorded yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      <footer className="mt-8 break-inside-avoid">
        <p className="text-[11px] text-ink-muted">
          {isUS() ? `Grades: ${US_SCALE_NOTE}` : `Grades: A+ ≥ ${s.aPlus}% · A ≥ ${s.a}% · B+ ≥ ${s.bPlus}% · B ≥ ${s.b}% · C ≥ ${s.c}% · D below ${s.c}%.`} Pass mark {center.passPercent}%.
        </p>
        <div className="mt-10 grid grid-cols-3 gap-8 text-center text-[12px] text-ink-muted">
          {[words().classTeacher, center.directorName ? `${center.directorName}, Director` : 'Director', 'Parent / guardian'].map((l) => (
            <div key={l}>
              <div className="mb-1 border-t border-ink/30" />
              {l}
            </div>
          ))}
        </div>
        <p className="mt-6 text-center text-[10px] text-ink-faint">
          Generated {formatDate(todayISO())} with {APP_NAME}
        </p>
      </footer>
    </article>
  );
}

export function ResultSheet({ exam }: { exam: Exam }) {
  const { center, students, markIndex, classNames, groupById, subjectById, studentById, batchById } = useStore();
  const stats = examStats(exam, markIndex, students, center);
  const roster = examRoster(exam, students);
  const marks = markIndex.get(exam.id);
  const absent = roster.filter((s) => marks?.get(s.id)?.absent);

  return (
    <article className={sheet}>
      <Letterhead
        right={
          <>
            <div className="eyebrow-text">{center.branding?.sheetTitle || 'Result sheet'}</div>
            <div className="mt-0.5 text-[13px] font-semibold">{formatDate(exam.date)}</div>
          </>
        }
      />
      <h1 className="mt-5 font-display text-xl font-extrabold tracking-tight">{exam.name}</h1>
      <p className="text-[13px] text-ink-muted">
        {classNames.get(exam.classId)} · {groupById.get(exam.groupId)?.name} · {subjectById.get(exam.subjectId)?.name} · Maximum {exam.maxMarks} marks
        {exam.syllabus && ` · ${exam.syllabus}`}
      </p>

      <section className="mt-4 grid grid-cols-4 divide-x divide-ink/10 rounded-2xl border border-ink/15">
        {[
          ['Average', `${stats.average ?? '—'}%`],
          ['Highest', `${stats.highest ?? '—'}%`],
          ['Pass rate', `${stats.passRate ?? '—'}%`],
          ['Sat', `${stats.present} / ${roster.length}`],
        ].map(([k, v]) => (
          <div key={k} className="px-3 py-3 text-center">
            <div className="text-[11px] text-ink-muted">{k}</div>
            <div className="num font-display text-lg font-bold">{v}</div>
          </div>
        ))}
      </section>

      <table className="mt-5 w-full text-[12.5px]">
        <thead>
          <tr className="border-b border-ink/15 text-left text-[11px] text-ink-muted">
            <th className="w-12 py-1.5 font-medium">Rank</th>
            <th className="py-1.5 font-medium">Student</th>
            <th className="py-1.5 font-medium">Batch</th>
            <th className="py-1.5 text-right font-medium">Marks</th>
            <th className="py-1.5 text-right font-medium">%</th>
            <th className="py-1.5 text-center font-medium">Grade</th>
          </tr>
        </thead>
        <tbody>
          {stats.results.map((r, i) => {
            const s = studentById.get(r.studentId);
            const tie = i > 0 && stats.results[i - 1].percent === r.percent;
            return (
              <tr key={r.studentId} className="border-b border-ink/[0.07]">
                <td className="num py-1.5">{tie ? '' : i + 1}</td>
                <td className="py-1.5 font-medium">
                  <span className="flex items-center gap-2">
                    {s?.photo && (
                      // eslint-disable-next-line @next/next/no-img-element -- small student photo on the printed sheet
                      <img src={photoUrl(s)} alt="" className="h-6 w-6 shrink-0 rounded-full object-cover" />
                    )}
                    {s?.name}
                  </span>
                </td>
                <td className="py-1.5 text-ink-muted">{batchById.get(s?.batchId ?? '')?.name}</td>
                <td className="num py-1.5 text-right">{r.marks}</td>
                <td className="num py-1.5 text-right font-semibold">{r.percent.toFixed(1).replace(/\.0$/, '')}</td>
                <td className="py-1.5 text-center font-semibold">{gradeFor(r.percent, center.gradingScale)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {absent.length > 0 && (
        <p className="mt-3 text-[12px] text-ink-muted">
          <span className="font-semibold text-ink">Absent:</span> {absent.map((s) => s.name).join(', ')}
        </p>
      )}
      <p className="mt-8 text-center text-[10px] text-ink-faint">
        Generated {formatDate(todayISO())} with {APP_NAME}
      </p>
    </article>
  );
}
