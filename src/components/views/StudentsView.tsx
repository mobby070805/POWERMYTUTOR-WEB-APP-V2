'use client';

import { ArrowDownUp, Download, Search, Upload, UserPlus, Users } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { BulkStudentsForm } from '@/components/forms/BulkStudentsForm';
import { useUI } from '@/components/layout/ui-context';
import { Avatar, Delta, EmptyState, PageHeader, ScoreText } from '@/components/ui/primitives';
import { compareRoll, csvEscape, downloadFile, photoUrl, slugify } from '@/lib/format';
import { useStore } from '@/lib/store';
import { useTerms } from '@/lib/terms';
import { useAcademyMode } from '@/lib/appApi';
import { levelOf, useProgressData } from './ProgressView';

type SortKey = 'roll' | 'name' | 'avg-desc' | 'avg-asc';

export function StudentsView() {
  const router = useRouter();
  const params = useSearchParams();
  const { students, classes, batches, summaries, classNames, batchById, center } = useStore();
  const terms = useTerms();
  const { openStudentForm } = useUI();
  const [q, setQ] = useState('');
  const [classId, setClassId] = useState(params.get('class') ?? '');
  const [batchId, setBatchId] = useState(params.get('batch') ?? '');
  const [status, setStatus] = useState<'active' | 'inactive' | ''>('active');
  const [sort, setSort] = useState<SortKey>('roll');
  const [bulk, setBulk] = useState(false);
  // Football, karate, dance…: levels instead of marks (as in the phone app).
  const mode = useAcademyMode();
  const marks = !mode || mode.marks;
  const { data: prog } = useProgressData();
  const levelName = (id: string, batch: string) => {
    const lv = prog ? levelOf(prog, id, batch) : null;
    return lv ? (lv.finished ? 'All done' : lv.current?.name ?? '—') : '—';
  };

  const classBatches = batches.filter((b) => !classId || b.classId === classId);

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    const list = students.filter(
      (s) =>
        (!classId || s.classId === classId) &&
        (!batchId || s.batchId === batchId) &&
        (!status || s.status === status) &&
        (!term ||
          s.name.toLowerCase().includes(term) ||
          s.code.toLowerCase().includes(term) ||
          s.parentName.toLowerCase().includes(term) ||
          s.parentPhone.replace(/\s/g, '').includes(term.replace(/\s/g, ''))),
    );
    const avg = (id: string) => summaries.get(id)?.average ?? -1;
    const classOrder = new Map(classes.map((c) => [c.id, c.order]));
    return list.sort((a, b) => {
      if (sort === 'name') return a.name.localeCompare(b.name);
      if (sort === 'avg-desc') return avg(b.id) - avg(a.id);
      if (sort === 'avg-asc') return (avg(a.id) < 0 ? 999 : avg(a.id)) - (avg(b.id) < 0 ? 999 : avg(b.id));
      const start = (id: string) => batchById.get(id)?.startTime ?? '';
      return (
        (classOrder.get(a.classId) ?? 0) - (classOrder.get(b.classId) ?? 0) ||
        start(a.batchId).localeCompare(start(b.batchId)) ||
        a.batchId.localeCompare(b.batchId) ||
        compareRoll(a.rollNumber, b.rollNumber)
      );
    });
  }, [students, classId, batchId, status, q, sort, summaries, classes, batchById]);

  function exportCsv() {
    const header = ['Student ID', 'Name', terms.Level, 'Batch', 'Roll', 'Parent', 'Phone', 'Email', 'Status', 'Joined', 'Average %', 'Exams'];
    const lines = rows.map((s) => {
      const sum = summaries.get(s.id);
      return [
        s.code, s.name, classNames.get(s.classId), batchById.get(s.batchId)?.name, s.rollNumber, s.parentName,
        s.parentPhone, s.parentEmail, s.status, s.joinedOn, sum?.average ?? '', sum?.attempted ?? 0,
      ]
        .map(csvEscape)
        .join(',');
    });
    downloadFile(`${slugify(center.name)}-students.csv`, [header.join(','), ...lines].join('\n'));
  }

  const cycleSort = () =>
    setSort((s) => (!marks ? (s === 'roll' ? 'name' : 'roll') : s === 'roll' ? 'avg-desc' : s === 'avg-desc' ? 'avg-asc' : s === 'avg-asc' ? 'name' : 'roll'));
  const sortLabel = { roll: `${terms.Level} & roll`, name: 'Name A–Z', 'avg-desc': 'Highest average', 'avg-asc': 'Lowest average' }[sort];

  return (
    <div>
      <PageHeader
        title="Students"
        description={`${students.filter((s) => s.status === 'active').length} active across ${batches.length} batch${batches.length === 1 ? '' : 'es'}`}
        actions={
          <>
            <button className="btn-ghost btn-sm" onClick={exportCsv} disabled={!rows.length}>
              <Download className="h-4 w-4" strokeWidth={1.8} />
              Export
            </button>
            <button className="btn-ghost btn-sm" onClick={() => setBulk(true)}>
              <Upload className="h-4 w-4" strokeWidth={1.8} />
              Bulk add
            </button>
            <button className="btn-primary btn-sm" onClick={() => openStudentForm()}>
              <UserPlus className="h-4 w-4" strokeWidth={1.8} />
              Add student
            </button>
          </>
        }
      />

      <div className="card overflow-hidden">
        <div className="flex flex-col gap-2 border-b border-ink/[0.07] p-3 sm:flex-row sm:items-center sm:p-4">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" strokeWidth={1.8} />
            <input
              className="input rounded-full pl-9"
              placeholder="Search name, ID, parent or phone"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-3 gap-2 sm:flex">
            <select
              className="select rounded-full py-2 pl-3 pr-7 text-[13px] sm:w-36"
              value={classId}
              onChange={(e) => {
                setClassId(e.target.value);
                setBatchId('');
              }}
              aria-label={terms.Level}
            >
              <option value="">All {terms.levels}</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <select className="select rounded-full py-2 pl-3 pr-7 text-[13px] sm:w-40" value={batchId} onChange={(e) => setBatchId(e.target.value)} aria-label="Batch">
              <option value="">All batches</option>
              {classBatches.map((b) => (
                <option key={b.id} value={b.id}>
                  {classId ? b.name : `${classNames.get(b.classId)} · ${b.name}`}
                </option>
              ))}
            </select>
            <select
              className="select rounded-full py-2 pl-3 pr-7 text-[13px] sm:w-32"
              value={status}
              onChange={(e) => setStatus(e.target.value as typeof status)}
              aria-label="Status"
            >
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
              <option value="">Everyone</option>
            </select>
          </div>
        </div>

        <div className="flex items-center justify-between px-4 py-2.5 text-[12px] text-ink-muted">
          <span className="num">{rows.length} shown</span>
          <button onClick={cycleSort} className="inline-flex items-center gap-1 font-medium hover:text-ink">
            <ArrowDownUp className="h-3.5 w-3.5" strokeWidth={1.8} />
            {sortLabel}
          </button>
        </div>

        {rows.length === 0 ? (
          <EmptyState
            icon={Users}
            title={students.length ? 'No students match' : 'No students yet'}
            description={students.length ? 'Try clearing a filter.' : marks ? 'Add your first student to start tracking marks.' : undefined}
            action={!students.length && <button className="btn-primary btn-sm" onClick={() => openStudentForm()}>Add student</button>}
          />
        ) : (
          <>
            {/* Desktop table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="table-base">
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>{terms.Level} · Batch</th>
                    <th>Roll</th>
                    <th>Parent</th>
                    {marks ? (
                      <>
                        <th className="text-right">Exams</th>
                        <th className="text-right">Average</th>
                        <th className="text-right">Trend</th>
                      </>
                    ) : (
                      <th className="text-right">{mode?.progressWord === 'Belts' ? 'Belt' : 'Level'}</th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((s) => {
                    const sum = summaries.get(s.id);
                    return (
                      <tr key={s.id} className="table-row-link" onClick={() => router.push(`/students/${s.id}`)}>
                        <td>
                          <Link href={`/students/${s.id}`} className="flex items-center gap-3" onClick={(e) => e.stopPropagation()}>
                            <Avatar name={s.name} size="sm" photo={photoUrl(s)} />
                            <span>
                              <span className="block font-medium text-ink">{s.name}</span>
                              <span className="num block text-[12px] text-ink-muted">
                                {s.code}
                                {s.status === 'inactive' && ' · Inactive'}
                              </span>
                            </span>
                          </Link>
                        </td>
                        <td className="text-ink-soft">
                          {classNames.get(s.classId)} · {batchById.get(s.batchId)?.name}
                        </td>
                        <td className="num text-ink-soft">{s.rollNumber}</td>
                        <td>
                          <span className="block text-ink-soft">{s.parentName || '—'}</span>
                          <span className="num block text-[12px] text-ink-muted">{s.parentPhone}</span>
                        </td>
                        {marks ? (
                          <>
                            <td className="num text-right text-ink-soft">{sum?.attempted ?? 0}</td>
                            <td className="text-right">
                              <ScoreText value={sum?.average ?? null} pass={center.passPercent} />
                            </td>
                            <td className="text-right">{sum?.change !== null && sum?.change !== undefined ? <Delta value={sum.change} /> : <span className="text-ink-faint">—</span>}</td>
                          </>
                        ) : (
                          <td className="text-right text-ink-soft">{levelName(s.id, s.batchId)}</td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Phone list */}
            <ul className="divide-y divide-ink/[0.06] md:hidden">
              {rows.map((s) => {
                const sum = summaries.get(s.id);
                return (
                  <li key={s.id}>
                    <Link href={`/students/${s.id}`} className="flex items-center gap-3 px-3.5 py-3 active:bg-cream-soft">
                      <Avatar name={s.name} size="sm" photo={photoUrl(s)} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-ink">{s.name}</span>
                        <span className="block truncate text-[12px] text-ink-muted">
                          {classNames.get(s.classId)} · {batchById.get(s.batchId)?.name} · #{s.rollNumber}
                        </span>
                      </span>
                      {marks ? (
                        <span className="text-right">
                          <ScoreText value={sum?.average ?? null} pass={center.passPercent} className="block text-sm" />
                          {sum?.change !== null && sum?.change !== undefined && <Delta value={sum.change} />}
                        </span>
                      ) : (
                        <span className="shrink-0 text-right text-[13px] text-ink-soft">{levelName(s.id, s.batchId)}</span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
      <BulkStudentsForm open={bulk} onClose={() => setBulk(false)} />
    </div>
  );
}
