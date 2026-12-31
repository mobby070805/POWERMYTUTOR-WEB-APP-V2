'use client';

import { FileText, Mail, NotebookPen, Pencil, Phone, Trash2, UserX } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { ChartLegend, LineChart } from '@/components/charts/LineChart';
import { ContactForm } from '@/components/forms/ContactForm';
import { useUI } from '@/components/layout/ui-context';
import { ConfirmDialog } from '@/components/ui/Modal';
import { Avatar, CardHeader, EmptyState, PageHeader, ScoreText, StatCard } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';
import { averageOf, examStats, rankStudents } from '@/lib/analytics';
import { formatDate, formatShortDate, gradeFor, whatsappNumber } from '@/lib/format';
import { CHANNEL_LABEL } from '@/lib/insights';
import { useStore } from '@/lib/store';
import { useTerms } from '@/lib/terms';
import type { Student } from '@/lib/types';
import { WhatsAppLogo } from '@/components/ui/WhatsAppLogo';
import { StudentPhoto } from '@/components/students/StudentPhoto';
import { isUS, localDay } from '@/lib/region';
import { LevelLadder, levelOf, useProgressData } from './ProgressView';

export function StudentProfileView({ id }: { id: string }) {
  const router = useRouter();
  const toast = useToast();
  const { openStudentForm } = useUI();
  const { studentById, summaries, students, classNames, batchById, teacherById, groups, markIndex, center, deleteStudent, attendanceStats, contacts, logContact } =
    useStore();
  const terms = useTerms();
  const [confirm, setConfirm] = useState(false);
  const [logFor, setLogFor] = useState<Student | null>(null);
  const student = studentById.get(id);
  const { data: prog } = useProgressData();

  const classStats = useMemo(() => {
    const sum = student ? summaries.get(student.id) : undefined;
    if (!student || !sum) return new Map<string, number | null>();
    return new Map(sum.results.map((r) => [r.exam.id, examStats(r.exam, markIndex, students, center).average]));
  }, [student, summaries, markIndex, students, center]);

  if (!student) {
    return (
      <EmptyState
        icon={UserX}
        title="Student not found"
        description="They may have been removed, or belong to another center."
        action={<Link href="/students" className="btn-ghost btn-sm">Back to students</Link>}
      />
    );
  }

  const sum = summaries.get(student.id)!;
  const batch = batchById.get(student.batchId);
  const teacher = batch ? teacherById.get(batch.teacherId) : undefined;
  const classmates = students.filter((s) => s.classId === student.classId && s.status === 'active');
  const ranking = rankStudents(classmates, summaries);
  const myRank = ranking.find((r) => r.student.id === student.id)?.rank;
  const scored = sum.results.filter((r) => r.percent !== null);
  // A ready-to-send progress note built only from recorded results; staff review it in WhatsApp before sending.
  const first = student.name.split(' ')[0];
  const recent = scored.slice(-3).reverse();
  const progressText = recent.length
    ? [
        `Hello ${student.parentName || 'Parent'}, here is ${first}'s progress at ${center.name}:`,
        ...recent.map((r) => `• ${r.exam.name} (${formatShortDate(r.exam.date)}): ${r.mark.marks}/${r.exam.maxMarks}`),
        `Average this year: ${sum.average}%${myRank ? ` · ${terms.level} rank ${myRank} of ${ranking.length}` : ''}.`,
      ].join('\n')
    : `Hello ${student.parentName || 'Parent'}, this is ${center.name} regarding ${student.name}.`;
  const wa = student.parentPhone ? `https://wa.me/${whatsappNumber(student.parentPhone)}?text=${encodeURIComponent(progressText)}` : '';
  const att = attendanceStats.get(student.id);
  const history = contacts.filter((c) => c.studentId === student.id);
  // Football, karate, dance…: level, skills and badges instead of marks (as in the phone app).
  const lv = prog ? levelOf(prog, student.id, student.batchId) : null;

  return (
    <div>
      <PageHeader
        back={{ href: '/students', label: 'Students' }}
        title={
          <span className="flex items-center gap-3">
            <StudentPhoto student={student} />
            <span className="min-w-0">
              <span className="block truncate">{student.name}</span>
              <span className="mt-1 block font-sans text-sm font-normal tracking-normal text-ink-muted">
                <span className="num">{student.code}</span> · {classNames.get(student.classId)} · {batch?.name} · Roll {student.rollNumber}
                {student.status === 'inactive' && <span className="pill-muted ml-2">Inactive</span>}
              </span>
            </span>
          </span>
        }
        actions={
          <>
            <button className="btn-ghost btn-sm" onClick={() => openStudentForm(student)}>
              <Pencil className="h-4 w-4" strokeWidth={1.8} />
              Edit
            </button>
            {!lv && <Link href={`/print/report-card/${student.id}`} target="_blank" className="btn-primary btn-sm">
              <FileText className="h-4 w-4" strokeWidth={1.8} />
              Report card
            </Link>}
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {lv ? (
          <>
            <StatCard label={lv.words.level} value={lv.finished ? 'All done' : lv.current?.name ?? '—'} sub={lv.label} />
            <StatCard label="Skills" value={lv.finished ? '—' : `${lv.done}/${lv.total}`} sub={lv.finished ? 'All levels done' : 'This level'} />
            <StatCard label="Badges" value={lv.badges.length} />
          </>
        ) : (
          <>
            <StatCard label="Average" value={sum.average === null ? '—' : `${sum.average}%`} delta={sum.change} sub={sum.change !== null ? 'Last 3 vs 3 before' : 'Across all exams'} />
            <StatCard label={`${terms.Level} rank`} value={myRank ? `#${myRank}` : '—'} sub={`of ${ranking.length} in ${classNames.get(student.classId)}`} />
            <StatCard label="Highest score" value={sum.highest === null ? '—' : `${sum.highest}%`} sub={sum.highest !== null ? `Grade ${gradeFor(sum.highest, center.gradingScale)}` : 'No results'} />
          </>
        )}
        <StatCard
          label="Attendance"
          value={
            att?.percent === null || att?.percent === undefined ? (
              '—'
            ) : (
              <span className={att.percent < center.attendanceAlertPercent ? 'text-danger' : ''}>{att.percent}%</span>
            )
          }
          sub={lv ? (att?.held ? `${att.present} of ${att.held} classes` : undefined) : att?.held ? `${att.present} of ${att.held} classes · ${sum.attempted === 1 ? '1 exam' : `${sum.attempted} exams`}` : `${sum.attempted === 1 ? '1 exam' : `${sum.attempted} exams`} taken`}
          href={`/attendance?batch=${student.batchId}`}
        />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
        {lv ? (
          <section className="card card-pad lg:col-span-2">
            <CardHeader title={`${lv.label} ${lv.words.progress.toLowerCase()}`} />
            <div className="mt-3">
              {lv.levels.length ? <LevelLadder lv={lv} /> : <p className="text-sm text-ink-muted">No levels set up yet.</p>}
            </div>
            {lv.badges.length > 0 && (
              <div className="mt-4">
                <div className="text-[12px] font-semibold uppercase tracking-[0.1em] text-ink-muted">Badges</div>
                <ul className="mt-1 space-y-0.5 text-[13px] text-ink">
                  {lv.badges.map((b) => (
                    <li key={b.id}>
                      {b.title} <span className="text-ink-muted">· {formatShortDate(localDay(b.at))}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        ) : (
        <section className="card card-pad lg:col-span-2">
          <CardHeader title="Score by exam" sub={`${student.name.split(' ')[0]} vs ${terms.level} average`} />
          <div className="mt-4">
            {scored.length ? (
              <>
                <LineChart
                  labels={scored.map((r) => formatShortDate(r.exam.date))}
                  details={scored.map((r) => r.exam.name)}
                  series={[
                    { id: 'me', label: student.name.split(' ')[0], tone: 'focus', values: scored.map((r) => r.percent) },
                    { id: 'class', label: `${terms.Level} average`, tone: 'context', values: scored.map((r) => classStats.get(r.exam.id) ?? null) },
                  ]}
                  reference={{ value: center.passPercent, label: 'Pass' }}
                />
                <div className="mt-2">
                  <ChartLegend
                    items={[
                      { label: student.name.split(' ')[0], tone: 'focus' },
                      { label: `${terms.Level} average`, tone: 'context' },
                    ]}
                  />
                </div>
              </>
            ) : (
              <EmptyState icon={FileText} title="No results yet" description="Scores appear once marks are entered." />
            )}
          </div>
        </section>
        )}

        <div className="space-y-4">
          {!lv && <section className="card card-pad">
            <CardHeader title="By exam type" />
            <div className="mt-3 divide-y divide-ink/[0.06]">
              {groups
                .filter((g) => sum.results.some((r) => r.exam.groupId === g.id))
                .map((g) => {
                  const rs = sum.results.filter((r) => r.exam.groupId === g.id);
                  const avg = averageOf(rs.map((r) => r.percent));
                  return (
                    <div key={g.id} className="flex items-center justify-between py-2.5 text-sm">
                      <span>
                        <span className="font-medium text-ink">{g.name}</span>
                        <span className="ml-1.5 text-[12px] text-ink-muted">{rs.length === 1 ? '1 exam' : `${rs.length} exams`}</span>
                      </span>
                      <ScoreText value={avg} pass={center.passPercent} />
                    </div>
                  );
                })}
              {sum.results.length === 0 && <p className="py-3 text-sm text-ink-muted">Nothing yet.</p>}
            </div>
          </section>}

          <section className="card card-pad">
            <CardHeader title="Parent contact" />
            <div className="mt-3 space-y-1 text-sm">
              <div className="font-medium text-ink">{student.parentName || 'Not added'}</div>
              {student.parentPhone && (
                <a href={`tel:${student.parentPhone.replace(/\s/g, '')}`} className="flex items-center gap-2 text-ink-soft hover:text-ink">
                  <Phone className="h-4 w-4 text-ink-muted" strokeWidth={1.8} />
                  <span className="num">{student.parentPhone}</span>
                </a>
              )}
              {student.parentEmail && (
                <a
                  href={`mailto:${student.parentEmail}`}
                  onClick={() => logContact(student.id, 'email')}
                  className="flex items-center gap-2 text-ink-soft hover:text-ink"
                >
                  <Mail className="h-4 w-4 text-ink-muted" strokeWidth={1.8} />
                  <span className="truncate">{student.parentEmail}</span>
                </a>
              )}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {wa && (
                <a
                  href={wa}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => logContact(student.id, 'whatsapp', recent.length ? 'Progress update' : '')}
                  className="btn-ghost btn-sm"
                >
                  <WhatsAppLogo className="h-[18px] w-[18px]" />
                  {recent.length ? 'Send progress on WhatsApp' : 'Message on WhatsApp'}
                </a>
              )}
              <button className="btn-ghost btn-sm" onClick={() => setLogFor(student)}>
                <NotebookPen className="h-4 w-4" strokeWidth={1.8} />
                Log call
              </button>
            </div>
            <div className="mt-4 border-t border-ink/[0.07] pt-3">
              <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-ink-muted">Recent contact</p>
              {history.length === 0 ? (
                <p className="mt-1.5 text-[13px] text-ink-muted">None logged yet.</p>
              ) : (
                <ul className="mt-1.5 space-y-1.5">
                  {history.slice(0, 4).map((c) => (
                    <li key={c.id} className="flex items-baseline justify-between gap-3 text-[13px]">
                      <span className="min-w-0 truncate text-ink-soft">
                        {c.channel === 'portal' ? 'Opened parent portal' : CHANNEL_LABEL[c.channel]}
                        {c.note ? <span className="text-ink-muted"> · {c.note}</span> : null}
                      </span>
                      <span className="shrink-0 text-[12px] text-ink-muted">{formatDate(localDay(c.at), { year: false })}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-y-2 border-t border-ink/[0.07] pt-3 text-[13px]">
              <dt className="text-ink-muted">Joined</dt>
              <dd className="text-right text-ink">{formatDate(student.joinedOn)}</dd>
              <dt className="text-ink-muted">Batch timing</dt>
              <dd className="text-right text-ink">{batch?.days}</dd>
              <dt className="text-ink-muted">Teacher</dt>
              <dd className="truncate text-right text-ink">{teacher?.name ?? '—'}</dd>
            </dl>
            {student.notes && <p className="mt-3 rounded-xl bg-cream-soft p-3 text-[13px] text-ink-soft">{student.notes}</p>}
          </section>
        </div>
      </div>

      {!lv && <section className="card mt-4 overflow-hidden">
        <div className="card-pad pb-0 sm:pb-0">
          <CardHeader title="Exam history" sub={`${sum.results.length} exams in ${center.activeYear}`} />
        </div>
        {sum.results.length === 0 ? (
          <p className="px-5 py-8 text-sm text-ink-muted">No exams recorded yet.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Exam</th>
                  <th className="text-right">{isUS() ? 'Score' : 'Marks'}</th>
                  <th className="text-right">Score</th>
                  <th className="text-center">Grade</th>
                  <th className="hidden text-right sm:table-cell">{terms.Level} avg</th>
                  <th className="hidden lg:table-cell">Remarks</th>
                </tr>
              </thead>
              <tbody>
                {[...sum.results].reverse().map((r) => (
                  <tr key={r.exam.id} className="table-row-link" onClick={() => router.push(`/exams/${r.exam.id}`)}>
                    <td className="whitespace-nowrap text-ink-muted">{formatShortDate(r.exam.date)}</td>
                    <td className="min-w-[180px] font-medium text-ink">{r.exam.name}</td>
                    <td className="num text-right text-ink-soft">
                      {r.mark.absent ? <span className="pill-muted">Absent</span> : `${r.mark.marks}/${r.exam.maxMarks}`}
                    </td>
                    <td className="text-right">
                      <ScoreText value={r.percent} pass={center.passPercent} />
                    </td>
                    <td className="text-center font-semibold">{r.percent === null ? '—' : gradeFor(r.percent, center.gradingScale)}</td>
                    <td className="num hidden text-right text-ink-muted sm:table-cell">
                      {classStats.get(r.exam.id) ?? '—'}
                      {classStats.get(r.exam.id) != null && '%'}
                    </td>
                    <td className="hidden max-w-[240px] truncate text-ink-muted lg:table-cell">{r.mark.remarks || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>}

      <div className="mt-6 flex justify-end">
        <button className="inline-flex items-center gap-1.5 text-[13px] font-medium text-danger hover:underline" onClick={() => setConfirm(true)}>
          <Trash2 className="h-4 w-4" strokeWidth={1.8} />
          Delete student
        </button>
      </div>

      <ContactForm student={logFor} onClose={() => setLogFor(null)} />
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title={`Delete ${student.name}?`}
        message={
          <>
            This removes the student and all {sum.results.length} of their marks. If they’ve only left, edit them and set status to{' '}
            <strong>Inactive</strong> instead — you keep their history.
          </>
        }
        onConfirm={() => {
          deleteStudent(student.id);
          toast(`${student.name} deleted`, 'info');
          router.push('/students');
        }}
      />
    </div>
  );
}
