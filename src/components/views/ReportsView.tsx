'use client';

import { ArrowUpRight, Download, FileSpreadsheet, FileText, Printer } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Avatar, CardHeader, PageHeader, ScoreText } from '@/components/ui/primitives';
import { hasResults, percentOf } from '@/lib/analytics';
import { compareRoll, csvEscape, downloadFile, formatShortDate, gradeFor, photoUrl, slugify } from '@/lib/format';
import { useStore } from '@/lib/store';
import { useTerms } from '@/lib/terms';

export function ReportsView() {
  const { classes, batches, students, exams, markIndex, summaries, center, classNames, batchById, groupById, subjectById, studentById, statusOf } = useStore();
  const terms = useTerms();
  const [batchId, setBatchId] = useState(
    () => classes.map((c) => batches.find((b) => b.classId === c.id)).find(Boolean)?.id ?? '',
  );
  const batch = batchById.get(batchId);
  const batchStudents = students
    .filter((s) => s.batchId === batchId && s.status === 'active')
    .sort((a, b) => compareRoll(a.rollNumber, b.rollNumber));
  const completed = exams.filter((e) => hasResults(statusOf(e.id))).reverse();

  function exportAllMarks() {
    const header = ['Date', 'Exam', 'Group', 'Subject', terms.Level, 'Student ID', 'Student', 'Batch', 'Marks', 'Max', 'Percent', 'Grade', 'Absent', 'Remarks'];
    const lines: string[] = [];
    for (const e of exams) {
      const inner = markIndex.get(e.id);
      if (!inner) continue;
      for (const m of inner.values()) {
        const s = studentById.get(m.studentId);
        if (!s) continue;
        const p = percentOf(m, e);
        lines.push(
          [
            e.date, e.name, groupById.get(e.groupId)?.name, subjectById.get(e.subjectId)?.name, classNames.get(e.classId), s.code, s.name,
            batchById.get(s.batchId)?.name, m.marks ?? '', e.maxMarks, p === null ? '' : p.toFixed(1), p === null ? '' : gradeFor(p, center.gradingScale),
            m.absent ? 'Yes' : '', m.remarks,
          ]
            .map(csvEscape)
            .join(','),
        );
      }
    }
    downloadFile(`${slugify(center.name)}-marks-${center.activeYear}.csv`, [header.join(','), ...lines].join('\n'));
  }

  function exportStudents() {
    const header = ['Student ID', 'Name', terms.Level, 'Batch', 'Roll', 'Parent', 'Phone', 'Email', 'Status', 'Joined', 'Average %', 'Exams'];
    const lines = students.map((s) =>
      [
        s.code, s.name, classNames.get(s.classId), batchById.get(s.batchId)?.name, s.rollNumber, s.parentName, s.parentPhone,
        s.parentEmail, s.status, s.joinedOn, summaries.get(s.id)?.average ?? '', summaries.get(s.id)?.attempted ?? 0,
      ]
        .map(csvEscape)
        .join(','),
    );
    downloadFile(`${slugify(center.name)}-students.csv`, [header.join(','), ...lines].join('\n'));
  }

  return (
    <div>
      <PageHeader title="Reports" description="Printable report cards and result sheets, plus spreadsheet exports." />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        <section className="card card-pad lg:col-span-3">
          <CardHeader
            title="Report cards"
            sub="One page per student with scores, grades, trend and remarks"
            action={
              batch && batchStudents.length > 0 && (
                <Link href={`/print/batch/${batch.id}`} target="_blank" className="btn-primary btn-sm">
                  <Printer className="h-4 w-4" strokeWidth={1.8} />
                  Print batch
                </Link>
              )
            }
          />
          <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <select className="select rounded-full py-2 text-[13px] sm:w-72" value={batchId} onChange={(e) => setBatchId(e.target.value)} aria-label="Batch">
              {classes.map((c) => (
                <optgroup key={c.id} label={c.name}>
                  {batches
                    .filter((b) => b.classId === c.id)
                    .map((b) => (
                      <option key={b.id} value={b.id}>
                        {c.name} · {b.name}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
            <span className="text-[12px] text-ink-muted">
              Title: <span className="font-semibold text-ink">{center.branding?.reportTitle || 'Progress report'}</span> ·{' '}
              <Link href="/settings#branding" className="font-semibold text-ink underline underline-offset-2">
                Change
              </Link>
            </span>
          </div>
          <ul className="mt-3 divide-y divide-ink/[0.06]">
            {batchStudents.length === 0 && <li className="py-6 text-center text-sm text-ink-muted">No active students in this batch.</li>}
            {batchStudents.map((s) => (
              <li key={s.id}>
                <Link
                  href={`/print/report-card/${s.id}`}
                  target="_blank"
                  className="group -mx-2 flex items-center gap-3 rounded-xl px-2 py-2.5 hover:bg-cream-soft"
                >
                  <Avatar name={s.name} size="sm" photo={photoUrl(s)} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-ink">{s.name}</span>
                    {s.rollNumber && <span className="num block truncate text-[12px] text-ink-muted">Roll {s.rollNumber}</span>}
                  </span>
                  <ScoreText value={summaries.get(s.id)?.average ?? null} pass={center.passPercent} className="text-sm" />
                  <ArrowUpRight className="h-4 w-4 text-ink-faint transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-ink" strokeWidth={1.8} />
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <div className="space-y-4 lg:col-span-2">
          <section className="card card-pad">
            <CardHeader title="Exam result sheets" sub="Ranked list for notice boards and parent groups" />
            <ul className="mt-3 max-h-[340px] divide-y divide-ink/[0.06] overflow-y-auto overflow-x-hidden px-2">
              {completed.length === 0 && <li className="py-6 text-center text-sm text-ink-muted">No completed exams yet.</li>}
              {completed.map((e) => (
                <li key={e.id}>
                  <Link href={`/print/result-sheet/${e.id}`} target="_blank" className="group -mx-2 flex items-center gap-3 rounded-xl px-2 py-2.5 hover:bg-cream-soft">
                    <FileText className="h-4 w-4 shrink-0 text-ink-muted" strokeWidth={1.8} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-ink">{e.name}</span>
                      <span className="block text-[12px] text-ink-muted">
                        {classNames.get(e.classId)} · {formatShortDate(e.date)}
                      </span>
                    </span>
                    <ArrowUpRight className="h-4 w-4 text-ink-faint transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-ink" strokeWidth={1.8} />
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          <section className="card card-pad">
            <CardHeader title="Exports" sub="Open in Excel or Google Sheets" />
            <div className="mt-4 flex flex-wrap gap-2">
              <button className="btn-ghost btn-sm" onClick={exportAllMarks}>
                <FileSpreadsheet className="h-4 w-4" strokeWidth={1.8} />
                All marks, {center.activeYear}
              </button>
              <button className="btn-ghost btn-sm" onClick={exportStudents}>
                <Download className="h-4 w-4" strokeWidth={1.8} />
                Student list
              </button>
              <Link href="/performance" className="btn-ghost btn-sm">
                <ArrowUpRight className="h-4 w-4" strokeWidth={1.8} />
                Rankings by class
              </Link>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
