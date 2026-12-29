'use client';

import Link from 'next/link';
import { compareRoll } from '@/lib/format';
import { useStore } from '@/lib/store';
import { PrintFrame, ReportCard, ResultSheet } from './PrintDocs';

function Missing({ what, back }: { what: string; back: string }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-cream-soft text-sm text-ink-muted">
      {what} not found in this center.
      <Link href={back} className="btn-ghost btn-sm">
        Go back
      </Link>
    </div>
  );
}

export function PrintReportCard({ id }: { id: string }) {
  const { studentById } = useStore();
  const s = studentById.get(id);
  if (!s) return <Missing what="Student" back="/reports" />;
  return (
    <PrintFrame title={`Report card · ${s.name}`} back={`/students/${s.id}`}>
      <ReportCard student={s} />
    </PrintFrame>
  );
}

export function PrintBatch({ id }: { id: string }) {
  const { batchById, students, classNames } = useStore();
  const b = batchById.get(id);
  if (!b) return <Missing what="Batch" back="/reports" />;
  const list = students.filter((s) => s.batchId === id && s.status === 'active').sort((a, c) => compareRoll(a.rollNumber, c.rollNumber));
  return (
    <PrintFrame title={`${classNames.get(b.classId)} · ${b.name} · ${list.length} report cards`} back="/reports">
      <div className="space-y-6 print:space-y-0">
        {list.map((s) => (
          <ReportCard key={s.id} student={s} />
        ))}
      </div>
    </PrintFrame>
  );
}

export function PrintResultSheet({ id }: { id: string }) {
  const { examById } = useStore();
  const e = examById.get(id);
  if (!e) return <Missing what="Exam" back="/exams" />;
  return (
    <PrintFrame title={`Result sheet · ${e.name}`} back={`/exams/${e.id}`}>
      <ResultSheet exam={e} />
    </PrintFrame>
  );
}
