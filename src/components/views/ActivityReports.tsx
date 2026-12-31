'use client';
import { Download } from 'lucide-react';
import { CardHeader, PageHeader } from '@/components/ui/primitives';
import { useAcademyMode } from '@/lib/appApi';
import { csvEscape, downloadFile, slugify, todayISO } from '@/lib/format';
import { useStore } from '@/lib/store';
import { useTerms } from '@/lib/terms';
import { levelOf, useProgressData } from './ProgressView';

/** Reports for academies without marks: spreadsheets of students, levels, attendance and fees. */
export function ActivityReports() {
  const { center, students, batches, attendance, invoices, classNames, batchById } = useStore();
  const terms = useTerms();
  const mode = useAcademyMode();
  const { data: prog } = useProgressData();
  const month = todayISO().slice(0, 7);
  const file = (what: string) => `${slugify(center.name)}-${what}.csv`;
  const csv = (header: string[], rows: unknown[][]) => [header.join(','), ...rows.map((r) => r.map((x) => csvEscape(x as string)).join(','))].join('\n');

  function exportStudents() {
    const rows = students.map((s) => {
      const lv = prog ? levelOf(prog, s.id, s.batchId) : null;
      return [s.code, s.name, classNames.get(s.classId), batchById.get(s.batchId)?.name, s.parentName, s.parentPhone, s.parentEmail, s.status, s.joinedOn, lv ? (lv.finished ? 'All done' : lv.current?.name ?? '') : ''];
    });
    downloadFile(file('students'), csv(['Student ID', 'Name', terms.Level, 'Batch', 'Parent', 'Phone', 'Email', 'Status', 'Joined', mode?.progressWord ?? 'Level'], rows));
  }

  function exportLevels() {
    if (!prog) return;
    const rows = students
      .filter((s) => s.status === 'active')
      .map((s) => ({ s, lv: levelOf(prog, s.id, s.batchId) }))
      .filter((r) => r.lv)
      .map(({ s, lv }) => [s.code, s.name, batchById.get(s.batchId)?.name, lv!.label, lv!.finished ? 'All done' : lv!.current?.name ?? '', `${lv!.done}/${lv!.total}`, lv!.badges.length]);
    downloadFile(file(`${(mode?.progressWord ?? 'levels').toLowerCase()}`), csv(['Student ID', 'Name', 'Batch', 'Activity', mode?.progressWord ?? 'Level', 'Skills done', 'Badges'], rows));
  }

  function exportAttendance() {
    const rows: unknown[][] = [];
    for (const a of attendance.filter((x) => x.date.startsWith(month)).sort((x, y) => x.date.localeCompare(y.date))) {
      const b = batchById.get(a.batchId);
      for (const s of students.filter((x) => x.batchId === a.batchId && x.status === 'active')) {
        rows.push([a.date, b ? `${classNames.get(b.classId)} · ${b.name}` : '', s.code, s.name, a.absentIds.includes(s.id) ? 'Absent' : 'Present']);
      }
    }
    downloadFile(file(`attendance-${month}`), csv(['Date', 'Batch', 'Student ID', 'Student', 'Status'], rows));
  }

  function exportFees() {
    const rows = invoices
      .filter((i) => i.month === month && i.status !== 'void')
      .map((i) => {
        const s = students.find((x) => x.id === i.studentId);
        return [i.number, s?.code, s?.name, i.month, i.dueOn, i.total, i.status === 'paid' ? 'Paid' : 'Due', i.paidOn ?? ''];
      });
    downloadFile(file(`fees-${month}`), csv(['Invoice', 'Student ID', 'Student', 'Month', 'Due', 'Amount', 'Status', 'Paid on'], rows));
  }

  return (
    <div>
      <PageHeader title="Reports" description={`${batches.length} batch${batches.length === 1 ? '' : 'es'}`} />
      <section className="card card-pad">
        <CardHeader title="Spreadsheets" sub="Open in Excel or Google Sheets" />
        <div className="mt-4 flex flex-wrap gap-2">
          <button className="btn-ghost btn-sm" onClick={exportStudents}>
            <Download className="h-4 w-4" strokeWidth={1.8} />
            Student list
          </button>
          <button className="btn-ghost btn-sm" onClick={exportLevels} disabled={!prog}>
            <Download className="h-4 w-4" strokeWidth={1.8} />
            {mode?.progressWord ?? 'Levels'}
          </button>
          <button className="btn-ghost btn-sm" onClick={exportAttendance}>
            <Download className="h-4 w-4" strokeWidth={1.8} />
            Attendance, this month
          </button>
          <button className="btn-ghost btn-sm" onClick={exportFees}>
            <Download className="h-4 w-4" strokeWidth={1.8} />
            Fees, this month
          </button>
        </div>
      </section>
    </div>
  );
}
