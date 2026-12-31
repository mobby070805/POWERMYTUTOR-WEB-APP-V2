'use client';

import { ClipboardPen, Download, FileText, GraduationCap, Pencil, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { BarList, ColumnChart } from '@/components/charts/ColumnChart';
import { useUI } from '@/components/layout/ui-context';
import { ConfirmDialog } from '@/components/ui/Modal';
import { CardHeader, EmptyState, PageHeader, ScoreText, StatCard, StatusPill } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';
import { averageOf, examRoster, examStats, hasResults, needsMarks } from '@/lib/analytics';
import { csvEscape, gradeList, downloadFile, formatDate, formatShortDate, gradeFor, relativeDay, slugify, todayISO, whatsappNumber } from '@/lib/format';
import { useStore } from '@/lib/store';
import { useTerms } from '@/lib/terms';
import { WhatsAppLogo } from '@/components/ui/WhatsAppLogo';
import { ExamCodes } from '@/components/results/ExamCodes';
import { isUS } from '@/lib/region';

export function ExamDetailView({ id }: { id: string }) {
  const router = useRouter();
  const toast = useToast();
  const { openExamForm } = useUI();
  const { examById, markIndex, students, center, classNames, groupById, subjectById, batchById, studentById, deleteExam, statusOf, logContact } = useStore();
  const terms = useTerms();
  const [confirm, setConfirm] = useState(false);
  const exam = examById.get(id);

  const data = useMemo(() => {
    if (!exam) return null;
    const status = statusOf(exam.id);
    const stats = examStats(exam, markIndex, students, center);
    const roster = examRoster(exam, students);
    const marks = markIndex.get(exam.id);
    const batchIds = Array.from(new Set(roster.map((s) => s.batchId)));
    const byBatch = batchIds.map((b) => ({
      label: batchById.get(b)?.name ?? 'Batch',
      value: averageOf(stats.results.filter((r) => studentById.get(r.studentId)?.batchId === b).map((r) => r.percent)),
      sub: `${stats.results.filter((r) => studentById.get(r.studentId)?.batchId === b).length} students`,
    }));
    return { status, stats, roster, marks, byBatch };
  }, [exam, markIndex, students, center, batchById, studentById, statusOf]);

  if (!exam || !data) {
    return (
      <EmptyState
        icon={GraduationCap}
        title="Exam not found"
        action={<Link href="/exams" className="btn-ghost btn-sm">Back to exams</Link>}
      />
    );
  }

  const { status, stats, roster, marks, byBatch } = data;
  const group = groupById.get(exam.groupId);
  const absentees = roster.filter((s) => marks?.get(s.id)?.absent);
  const results = hasResults(status);
  const missing = results ? roster.filter((s) => !marks?.has(s.id)) : [];

  /** A ready-to-send WhatsApp note for one student's result — nothing is sent until staff press send. */
  function waLink(studentId: string, marksGot: number, percent: number) {
    const s = studentById.get(studentId);
    if (!exam || !s?.parentPhone) return '';
    const text =
      `Hello ${s.parentName || 'Parent'}, ${s.name.split(' ')[0]} scored ${marksGot}/${exam.maxMarks} ` +
      `(${percent.toFixed(0)}%, grade ${gradeFor(percent, center.gradingScale)}) in ${exam.name} on ${formatShortDate(exam.date)}. ` +
      `${terms.Level} average: ${stats.average}%. — ${center.name}`;
    return `https://wa.me/${whatsappNumber(s.parentPhone)}?text=${encodeURIComponent(text)}`;
  }

  function exportCsv() {
    if (!exam) return;
    const header = ['Rank', 'Student ID', 'Name', 'Batch', 'Marks', 'Max', 'Percent', 'Grade', 'Remarks'];
    const lines = stats.results.map((r, i) => {
      const s = studentById.get(r.studentId);
      return [i + 1, s?.code, s?.name, batchById.get(s?.batchId ?? '')?.name, r.marks, exam.maxMarks, r.percent.toFixed(1), gradeFor(r.percent, center.gradingScale), marks?.get(r.studentId)?.remarks]
        .map(csvEscape)
        .join(',');
    });
    absentees.forEach((s) => lines.push(['', s.code, s.name, batchById.get(s.batchId)?.name, 'Absent', exam.maxMarks, '', '', ''].map(csvEscape).join(',')));
    downloadFile(`${slugify(exam.name)}-results.csv`, [header.join(','), ...lines].join('\n'));
  }

  return (
    <div>
      <PageHeader
        back={{ href: '/exams', label: 'Exams' }}
        title={exam.name}
        description={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <StatusPill status={status} />
            <span>
              {classNames.get(exam.classId)} · {group?.name} · {subjectById.get(exam.subjectId)?.name} · {formatDate(exam.date, { weekday: true })} ·{' '}
              {exam.maxMarks} marks
            </span>
          </span>
        }
        actions={
          <>
            <button className="btn-ghost btn-sm" onClick={() => openExamForm(exam)}>
              <Pencil className="h-4 w-4" strokeWidth={1.8} />
              Edit
            </button>
            {results && (
              <>
                <button className="btn-ghost btn-sm hidden sm:inline-flex" onClick={exportCsv}>
                  <Download className="h-4 w-4" strokeWidth={1.8} />
                  CSV
                </button>
                <Link href={`/print/result-sheet/${exam.id}`} target="_blank" className="btn-ghost btn-sm">
                  <FileText className="h-4 w-4" strokeWidth={1.8} />
                  Result sheet
                </Link>
              </>
            )}
            {status !== 'upcoming' && (
              <Link href={`/marks?exam=${exam.id}`} className="btn-primary btn-sm">
                <ClipboardPen className="h-4 w-4" strokeWidth={1.8} />
                {status === 'pending' ? 'Enter marks' : status === 'partial' ? 'Finish marks' : 'Edit marks'}
              </Link>
            )}
          </>
        }
      />

      {status === 'partial' && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-ink/15 bg-white px-4 py-3 text-sm">
          <span>
            <span className="font-semibold">{missing.length === 1 ? '1 student still needs marks.' : `${missing.length} students still need marks.`}</span>{' '}
            <span className="text-ink-muted">Averages below use the {stats.entered} entered so far.</span>
          </span>
          <Link href={`/marks?exam=${exam.id}`} className="btn-primary btn-sm">
            Finish marks
          </Link>
        </div>
      )}

      <div className="mb-4 [&>section]:mt-0">
        <ExamCodes exam={exam} />
      </div>

      {!results ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <section className="card card-pad lg:col-span-2">
            <CardHeader title="Exam details" />
            <dl className="mt-4 grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-[12px] text-ink-muted">Portion</dt>
                <dd className="mt-0.5 text-ink">{exam.syllabus || '—'}</dd>
              </div>
              <div>
                <dt className="text-[12px] text-ink-muted">When</dt>
                <dd className="mt-0.5 text-ink">{relativeDay(exam.date, todayISO())}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-[12px] text-ink-muted">Instructions</dt>
                <dd className="mt-0.5 whitespace-pre-line text-ink">{exam.instructions || '—'}</dd>
              </div>
            </dl>
          </section>
          <section className="card card-pad">
            <CardHeader title={`${roster.length} students sitting`} />
            <ul className="mt-3 space-y-2 text-sm">
              {Array.from(new Set(roster.map((s) => s.batchId))).map((b) => (
                <li key={b} className="flex justify-between">
                  <span className="text-ink-soft">{batchById.get(b)?.name}</span>
                  <span className="num font-semibold">{roster.filter((s) => s.batchId === b).length}</span>
                </li>
              ))}
            </ul>
            {needsMarks(status) ? (
              <Link href={`/marks?exam=${exam.id}`} className="btn-primary btn-sm mt-5 w-full">
                Enter marks now
              </Link>
            ) : (
              <Link href={`/marks?exam=${exam.id}`} className="btn-ghost btn-sm mt-5 w-full">
                Held early? Enter marks
              </Link>
            )}
          </section>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <StatCard label="Average" value={`${stats.average}%`} sub={`Grade ${gradeFor(stats.average ?? 0, center.gradingScale)}`} />
            <StatCard label="Pass rate" value={`${stats.passRate}%`} sub={`Pass mark ${center.passPercent}%`} />
            <StatCard label="Highest / lowest" value={`${stats.highest}%`} sub={`Lowest ${stats.lowest}%`} />
            <StatCard label="Attendance" value={`${stats.present}/${roster.length}`} sub={
                missing.length
                  ? `${missing.length} not entered yet`
                  : absentees.length
                    ? `${absentees.length} absent`
                    : 'Everyone sat it'
              }
            />
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
            <section className="card card-pad">
              <CardHeader title="Grade distribution" sub={`${stats.present} students`} />
              <div className="mt-5">
                <ColumnChart
                  data={gradeList().map((g) => ({ label: g, value: stats.gradeCounts[g], detail: `${stats.gradeCounts[g]} students got ${g}` }))}
                />
              </div>
            </section>
            <section className="card card-pad">
              <CardHeader title="Batch averages" sub="Line marks the pass mark" />
              <div className="mt-5">
                <BarList rows={byBatch} marker={{ value: center.passPercent, label: 'Pass mark' }} />
              </div>
            </section>
          </div>

          <section className="card mt-4 overflow-hidden">
            <div className="card-pad pb-0 sm:pb-0">
              <CardHeader title="Results" sub="Ranked by score" />
            </div>
            <div className="mt-3 overflow-x-auto">
              <table className="table-base">
                <thead>
                  <tr>
                    <th className="w-12">Rank</th>
                    <th>Student</th>
                    <th className="hidden sm:table-cell">Batch</th>
                    <th className="text-right">{isUS() ? 'Score' : 'Marks'}</th>
                    <th className="text-right">Score</th>
                    <th className="text-center">Grade</th>
                    <th className="hidden lg:table-cell">Remarks</th>
                    <th className="w-12">
                      <span className="sr-only">Send to parent</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {stats.results.map((r, i) => {
                    const s = studentById.get(r.studentId);
                    if (!s) return null;
                    const rank = i > 0 && stats.results[i - 1].percent === r.percent ? undefined : i + 1;
                    return (
                      <tr key={r.studentId} className="table-row-link" onClick={() => router.push(`/students/${s.id}`)}>
                        <td>{rank && (rank <= 3 ? <span className="step-dot">{rank}</span> : <span className="num pl-2 text-ink-muted">{rank}</span>)}</td>
                        <td>
                          <Link href={`/students/${s.id}`} onClick={(ev) => ev.stopPropagation()} className="block font-medium text-ink hover:underline">
                            {s.name}
                          </Link>
                          <span className="num block text-[12px] text-ink-muted">{s.code}</span>
                        </td>
                        <td className="hidden text-ink-soft sm:table-cell">{batchById.get(s.batchId)?.name}</td>
                        <td className="num text-right text-ink-soft">
                          {r.marks}/{exam.maxMarks}
                        </td>
                        <td className="text-right">
                          <ScoreText value={r.percent} pass={center.passPercent} />
                        </td>
                        <td className="text-center font-semibold">{gradeFor(r.percent, center.gradingScale)}</td>
                        <td className="hidden max-w-[260px] truncate text-ink-muted lg:table-cell">{marks?.get(r.studentId)?.remarks || '—'}</td>
                        <td className="text-right">
                          {waLink(r.studentId, r.marks, r.percent) && (
                            <a
                              href={waLink(r.studentId, r.marks, r.percent)}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(ev) => {
                                ev.stopPropagation();
                                logContact(r.studentId, 'whatsapp', `Result: ${exam.name}`);
                              }}
                              className="icon-btn h-8 w-8"
                              title={`Send ${s.name.split(' ')[0]}'s result to parent on WhatsApp`}
                              aria-label={`Send ${s.name}'s result on WhatsApp`}
                            >
                              <WhatsAppLogo className="h-[18px] w-[18px]" />
                            </a>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {[...absentees, ...missing].map((s) => (
                    <tr key={s.id} className="table-row-link" onClick={() => router.push(`/students/${s.id}`)}>
                      <td />
                      <td>
                        <span className="block font-medium text-ink">{s.name}</span>
                        <span className="num block text-[12px] text-ink-muted">{s.code}</span>
                      </td>
                      <td className="hidden text-ink-soft sm:table-cell">{batchById.get(s.batchId)?.name}</td>
                      <td className="text-right" colSpan={3}>
                        <span className="pill-muted">{marks?.get(s.id)?.absent ? 'Absent' : 'Not entered'}</span>
                      </td>
                      <td className="hidden lg:table-cell" />
                      <td />
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      <div className="mt-6 flex justify-end">
        <button className="inline-flex items-center gap-1.5 text-[13px] font-medium text-danger hover:underline" onClick={() => setConfirm(true)}>
          <Trash2 className="h-4 w-4" strokeWidth={1.8} />
          Delete exam
        </button>
      </div>
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Delete this exam?"
        message={
          <>
            <strong>{exam.name}</strong> and {stats.entered ? `all ${stats.entered} marks entered for it` : 'its schedule'} will be removed. This can’t be undone.
          </>
        }
        onConfirm={() => {
          deleteExam(exam.id);
          toast('Exam deleted', 'info');
          router.push('/exams');
        }}
      />
    </div>
  );
}
