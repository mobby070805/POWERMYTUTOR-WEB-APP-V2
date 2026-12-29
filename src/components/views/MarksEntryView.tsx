'use client';

import { CalendarClock, Check, ClipboardPen, FileDown, NotebookPen, Upload, UserPlus } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { EmptyState, PageHeader, ProgressBar, Segmented, StatusPill } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';
import { examRoster } from '@/lib/analytics';
import { academicYearStart, csvEscape, downloadFile, formatDate, formatShortDate, gradeFor, round1, slugify } from '@/lib/format';
import { GoogleSheetImport } from '@/components/forms/GoogleSheetImport';
import { parseMarks } from '@/lib/marksImport';
import { useStore } from '@/lib/store';
import { useTerms } from '@/lib/terms';
import type { Exam, ExamStatus, MarkRecord, Student } from '@/lib/types';

interface Row {
  marks: string;
  absent: boolean;
  remarks: string;
}

export function MarksEntryView() {
  const params = useSearchParams();
  const router = useRouter();
  const { exams, classNames, progress } = useStore();

  // Work first: half-entered, then not started (oldest first), then completed (newest first),
  // then scheduled ones — a test is sometimes held earlier than planned.
  const options = useMemo(() => {
    const rank: Record<ExamStatus, number> = { partial: 0, pending: 1, completed: 2, upcoming: 3 };
    return exams
      .map((e) => ({ e, p: progress.get(e.id)! }))
      .sort((a, b) => {
        if (a.p.status !== b.p.status) return rank[a.p.status] - rank[b.p.status];
        if (a.p.status === 'completed') return b.e.date.localeCompare(a.e.date);
        return a.e.date.localeCompare(b.e.date);
      });
  }, [exams, progress]);

  const requested = params.get('exam');
  const fallback = options.find((x) => x.p.status !== 'upcoming');
  const examId = options.find((x) => x.e.id === requested)?.e.id ?? fallback?.e.id ?? '';
  const exam = options.find((x) => x.e.id === examId)?.e;
  const dirtyRef = useRef(false);

  // Pin the chosen exam in the URL, so saving (which changes its status) doesn't jump to another exam.
  useEffect(() => {
    if (examId && requested !== examId) router.replace(`/marks?exam=${examId}`);
  }, [examId, requested, router]);

  if (!exam) {
    return (
      <div>
        <PageHeader title="Marks entry" />
        <div className="card">
          <EmptyState
            icon={ClipboardPen}
            title="No exams to enter yet"
            description="Schedule an exam first. Its marks sheet appears here."
            action={<Link href="/exams" className="btn-primary btn-sm">Go to exams</Link>}
          />
        </div>
      </div>
    );
  }

  const group = (label: string, statuses: ExamStatus[]) => {
    const list = options.filter((x) => statuses.includes(x.p.status));
    if (!list.length) return null;
    return (
      <optgroup label={label}>
        {list.map(({ e, p }) => (
          <option key={e.id} value={e.id}>
            {e.name} · {classNames.get(e.classId)} · {formatShortDate(e.date)}
            {p.status === 'partial' ? ` · ${p.entered}/${p.roster}` : ''}
          </option>
        ))}
      </optgroup>
    );
  };

  return (
    <div>
      <PageHeader
        title="Marks entry"
        description={
          <>
            <span className="hidden sm:inline">Type a mark and press Enter to jump to the next student. Press A for absent.</span>
            <span className="sm:hidden">Type a mark, tap Next on your keyboard. Tap AB for absent.</span>
          </>
        }
        actions={
          <select
            className="select w-full rounded-full py-2 text-[13px] sm:w-[360px]"
            value={examId}
            onChange={(e) => {
              if (dirtyRef.current && !window.confirm('You have unsaved marks. Switch exam and discard them?')) return;
              dirtyRef.current = false;
              router.replace(`/marks?exam=${e.target.value}`);
            }}
            aria-label="Choose exam"
          >
            {group('Needs marks', ['partial', 'pending'])}
            {group('Completed (edit)', ['completed'])}
            {group('Scheduled (held early?)', ['upcoming'])}
          </select>
        }
      />
      <MarksSheet key={exam.id} exam={exam} onDirtyChange={(d) => (dirtyRef.current = d)} />
    </div>
  );
}

function MarksSheet({ exam, onDirtyChange }: { exam: Exam; onDirtyChange: (dirty: boolean) => void }) {
  const toast = useToast();
  const { students, markIndex, center, classNames, batchById, groupById, saveMarks, saveStudent, progress } = useStore();
  const terms = useTerms();
  const roster = useMemo(() => examRoster(exam, students), [exam, students]);
  // Students of this class/batch left off only because their join date is after the exam — usually
  // a center that added existing students after it had already held tests.
  const late = useMemo(
    () =>
      students.filter(
        (s) =>
          s.status === 'active' &&
          s.classId === exam.classId &&
          (exam.batchIds.length === 0 || exam.batchIds.includes(s.batchId)) &&
          Boolean(s.joinedOn) &&
          s.joinedOn > exam.date,
      ),
    [students, exam],
  );
  const existing = markIndex.get(exam.id);

  const initialRows = useMemo(() => {
    const out: Record<string, Row> = {};
    for (const s of roster) {
      const m = existing?.get(s.id);
      out[s.id] = { marks: m && m.marks !== null ? String(m.marks) : '', absent: !!m?.absent, remarks: m?.remarks ?? '' };
    }
    return out;
    // Only on mount / exam switch — edits live in local state until saved.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exam.id]);

  const [rows, setRows] = useState<Record<string, Row>>(initialRows);
  const [dirty, setDirty] = useState(false);
  const [batch, setBatch] = useState('all');
  const [importOpen, setImportOpen] = useState(false);
  const inputs = useRef<Map<string, HTMLInputElement>>(new Map());

  // Students who join the roster while the sheet is open (e.g. after "Include them") get a row.
  useEffect(() => {
    setRows((prev) => {
      const missing = roster.filter((s) => !prev[s.id]);
      if (!missing.length) return prev;
      const next = { ...prev };
      for (const s of missing) {
        const m = existing?.get(s.id);
        next[s.id] = { marks: m && m.marks !== null ? String(m.marks) : '', absent: !!m?.absent, remarks: m?.remarks ?? '' };
      }
      return next;
    });
  }, [roster, existing]);

  /** They were already studying: count them from the start of the year, so every test this year includes them. */
  function includeLate() {
    const from = [academicYearStart(center.activeYear), exam.date].sort()[0];
    for (const s of late) saveStudent({ ...s, joinedOn: from });
    toast(`${late.length} student${late.length > 1 ? 's' : ''} added to this exam (join date set to ${formatShortDate(from)})`);
  }

  useEffect(() => {
    onDirtyChange(dirty);
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    // In-app links don't trigger beforeunload, so ask before any link click leaves the sheet.
    const guard = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest('a');
      if (!a || a.target === '_blank' || e.defaultPrevented) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname === '/marks') return;
      if (!window.confirm('You have unsaved marks. Leave without saving?')) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('beforeunload', warn);
    document.addEventListener('click', guard, true);
    return () => {
      window.removeEventListener('beforeunload', warn);
      document.removeEventListener('click', guard, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dirty]);

  const batchIds = Array.from(new Set(roster.map((s) => s.batchId)));
  const visible = roster.filter((s) => batch === 'all' || s.batchId === batch);

  const parsed = (r: Row) => (r.marks === '' ? null : Number(r.marks));
  const invalid = (r: Row) => {
    const v = parsed(r);
    return !r.absent && v !== null && (!Number.isFinite(v) || v < 0 || v > exam.maxMarks);
  };

  const entered = roster.filter((s) => rows[s.id] && (rows[s.id].absent || rows[s.id].marks !== '')).length;
  const errors = roster.filter((s) => rows[s.id] && invalid(rows[s.id])).length;
  const scores = roster
    .map((s) => rows[s.id])
    .filter((r) => r && !r.absent && r.marks !== '' && !invalid(r))
    .map((r) => (Number(r.marks) / exam.maxMarks) * 100);
  const liveAvg = scores.length ? round1(scores.reduce((a, b) => a + b, 0) / scores.length) : null;

  function update(id: string, patch: Partial<Row>) {
    setRows((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));
    setDirty(true);
  }

  function focusRow(index: number) {
    const s = visible[index];
    if (!s) return;
    const el = inputs.current.get(s.id);
    el?.focus();
    el?.select();
  }

  function onMarksKey(e: React.KeyboardEvent<HTMLInputElement>, index: number, id: string) {
    if (e.key === 'Enter' || e.key === 'ArrowDown') {
      e.preventDefault();
      focusRow(index + 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      focusRow(index - 1);
    } else if (e.key.toLowerCase() === 'a' && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      const absent = !rows[id].absent;
      update(id, { absent, marks: '' });
      if (absent) focusRow(index + 1);
    }
  }

  function save() {
    if (errors) {
      toast(`Fix ${errors} mark${errors > 1 ? 's' : ''} above ${exam.maxMarks} or below 0 first.`, 'error');
      return;
    }
    const records: MarkRecord[] = roster
      .filter((s) => rows[s.id] && (rows[s.id].absent || rows[s.id].marks !== ''))
      .map((s) => ({
        examId: exam.id,
        studentId: s.id,
        marks: rows[s.id].absent ? null : Number(rows[s.id].marks),
        absent: rows[s.id].absent,
        remarks: rows[s.id].remarks.trim(),
      }));
    // Keep marks of students no longer on the roster (e.g. who left mid-year).
    const outside = Array.from(existing?.values() ?? []).filter((m) => !roster.some((s) => s.id === m.studentId));
    saveMarks(exam.id, [...outside, ...records]);
    setDirty(false);
    const blank = roster.length - records.length;
    toast(
      blank
        ? `Saved ${records.length} marks · ${blank} still blank`
        : `All ${records.length} marks saved — results are live on the exam page`,
    );
  }

  function applyImport(items: { studentId: string; marks: number | null; absent: boolean; remarks?: string }[]) {
    setRows((prev) => {
      const next = { ...prev };
      for (const it of items) {
        next[it.studentId] = {
          marks: it.absent || it.marks === null ? '' : String(it.marks),
          absent: it.absent,
          remarks: it.remarks ?? prev[it.studentId]?.remarks ?? '',
        };
      }
      return next;
    });
    setDirty(true);
    toast(`${items.length} rows filled in. Review, then save.`, 'info');
  }

  const p = progress.get(exam.id);
  const status = p?.status ?? 'pending';
  const group = groupById.get(exam.groupId);
  const early = status === 'upcoming';

  return (
    <>
      <section className="card card-pad">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-lg font-bold tracking-tight">{exam.name}</h2>
              <StatusPill status={status} progress={p} />
            </div>
            <p className="mt-0.5 text-[13px] text-ink-muted">
              {classNames.get(exam.classId)} · {group?.name} · {formatShortDate(exam.date)} · out of <span className="num font-semibold text-ink">{exam.maxMarks}</span>
            </p>
          </div>
          <div className="flex gap-2">
            <button className="btn-ghost btn-sm" onClick={() => setImportOpen(true)}>
              <Upload className="h-4 w-4" strokeWidth={1.8} />
              Import
            </button>
            <button className="btn-primary btn-sm" onClick={save} disabled={!dirty}>
              {dirty ? 'Save marks' : (
                <>
                  <Check className="h-4 w-4" strokeWidth={2.2} /> Saved
                </>
              )}
            </button>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-3 gap-3 border-t border-ink/[0.07] pt-4">
          <div>
            <div className="text-[12px] text-ink-muted">Entered</div>
            <div className="num font-display text-lg font-bold">
              {entered}
              <span className="text-sm font-medium text-ink-muted">/{roster.length}</span>
            </div>
          </div>
          <div>
            <div className="text-[12px] text-ink-muted">Live average</div>
            <div className="num font-display text-lg font-bold">{liveAvg === null ? '—' : `${liveAvg}%`}</div>
          </div>
          <div>
            <div className="text-[12px] text-ink-muted">{errors ? 'Errors' : 'Unsaved'}</div>
            <div className={`font-display text-lg font-bold ${errors ? 'text-danger' : ''}`}>{errors ? errors : dirty ? 'Yes' : 'No'}</div>
          </div>
        </div>
        <div className="mt-3">
          <ProgressBar value={entered} max={roster.length} tone="green" />
        </div>
      </section>

      {early && (
        <div className="mt-4 flex items-start gap-3 rounded-2xl border border-ink/15 bg-white px-4 py-3 text-sm">
          <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted" strokeWidth={1.8} />
          <span>
            This exam is scheduled for <strong>{formatDate(exam.date, { weekday: true })}</strong>. If it was held early, enter
            marks as usual — consider editing its date so reports show the right day.
          </span>
        </div>
      )}

      {late.length > 0 && (
        <div className="mt-4 flex flex-col gap-3 rounded-2xl border border-ink/15 bg-white px-4 py-3 text-sm sm:flex-row sm:items-center">
          <UserPlus className="hidden h-4 w-4 shrink-0 text-ink-muted sm:block" strokeWidth={1.8} />
          <span className="flex-1">
            <strong>
              {late.length} student{late.length > 1 ? 's' : ''} of {classNames.get(exam.classId)} {late.length > 1 ? 'aren’t' : 'isn’t'} listed
            </strong>{' '}
            — the join date ({formatShortDate(late.map((s) => s.joinedOn).sort()[0])}) is after this exam ({formatShortDate(exam.date)}). If they were already
            studying, include them.
          </span>
          <button className="btn-ink btn-sm shrink-0" onClick={includeLate}>
            Include {late.length > 1 ? `all ${late.length}` : 'them'}
          </button>
        </div>
      )}

      {batchIds.length > 1 && (
        <div className="mt-4">
          <Segmented
            id="marks-batch"
            size="sm"
            value={batch}
            onChange={setBatch}
            options={[{ value: 'all', label: 'All batches' }, ...batchIds.map((b) => ({ value: b, label: batchById.get(b)?.name ?? b }))]}
          />
        </div>
      )}

      <section className="card mt-3 overflow-hidden">
        {roster.length === 0 ? (
          <EmptyState icon={ClipboardPen} title="No students in this exam" description={`Add students to this ${terms.level}, or change the exam’s batches.`} />
        ) : (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th className="hidden w-12 sm:table-cell">Roll</th>
                  <th>Student</th>
                  <th className="w-[124px]">
                    Marks <span className="font-normal text-ink-faint">/ {exam.maxMarks}</span>
                  </th>
                  <th className="hidden w-20 text-right sm:table-cell">Score</th>
                  <th className="hidden w-16 text-center sm:table-cell">Grade</th>
                  <th className="hidden md:table-cell">Remarks</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((s, i) => (
                  <MarkRow
                    key={s.id}
                    student={s}
                    row={rows[s.id] ?? { marks: '', absent: false, remarks: '' }}
                    exam={exam}
                    index={i}
                    showBatch={batchIds.length > 1 && batch === 'all'}
                    batchName={batchById.get(s.batchId)?.name ?? ''}
                    invalid={Boolean(rows[s.id]) && invalid(rows[s.id])}
                    grade={(p) => gradeFor(p, center.gradingScale)}
                    pass={center.passPercent}
                    register={(el) => (el ? inputs.current.set(s.id, el) : inputs.current.delete(s.id))}
                    onChange={(patch) => update(s.id, patch)}
                    onKeyDown={(e) => onMarksKey(e, i, s.id)}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {dirty && (
        <div className="no-print sticky bottom-20 z-30 mt-4 flex justify-center lg:bottom-4">
          <div className="flex items-center gap-3 rounded-full border border-ink/10 bg-white py-2 pl-5 pr-2 text-sm text-ink shadow-lift">
            <span>Unsaved changes</span>
            <button className="btn-primary btn-sm" onClick={save}>
              Save marks
            </button>
          </div>
        </div>
      )}

      <ImportModal open={importOpen} onClose={() => setImportOpen(false)} exam={exam} roster={roster} late={late} onApply={applyImport} />
    </>
  );
}

function MarkRow({
  student: s,
  row,
  exam,
  showBatch,
  batchName,
  invalid,
  grade,
  pass,
  register,
  onChange,
  onKeyDown,
}: {
  student: Student;
  row: Row;
  exam: Exam;
  index: number;
  showBatch: boolean;
  batchName: string;
  invalid: boolean;
  grade: (p: number) => string;
  pass: number;
  register: (el: HTMLInputElement | null) => void;
  onChange: (patch: Partial<Row>) => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void;
}) {
  const value = row.marks === '' ? null : Number(row.marks);
  const percent = !row.absent && value !== null && !invalid ? (value / exam.maxMarks) * 100 : null;
  const [note, setNote] = useState(false);
  return (
    <Fragment>
    <tr className={row.absent ? 'bg-cream-soft/60' : ''}>
      <td className="num hidden text-ink-muted sm:table-cell">{s.rollNumber}</td>
      <td className="pr-1 sm:pr-4">
        <span className="block font-medium leading-snug text-ink">{s.name}</span>
        <span className="num block text-[12px] text-ink-muted">
          <span className="sm:hidden">#{s.rollNumber}</span>
          <span className="hidden sm:inline">{s.code}</span>
          {showBatch && ` · ${batchName}`}
        </span>
      </td>
      <td>
        <div className="flex items-center gap-1.5">
          <input
            ref={register}
            className={`input num h-9 w-16 px-2 text-center ${invalid ? 'input-error' : ''} ${row.absent ? 'bg-cream-soft placeholder:font-semibold placeholder:text-ink' : ''}`}
            inputMode="decimal"
            value={row.absent ? '' : row.marks}
            placeholder={row.absent ? 'AB' : '–'}
            onChange={(e) => {
              const raw = e.target.value;
              // Typing "a" marks absent (also covers keyboards that skip keydown, e.g. some mobiles).
              if (/a/i.test(raw)) return onChange({ absent: true, marks: '' });
              onChange({ absent: false, marks: raw.replace(/[^\d.]/g, '') });
            }}
            onKeyDown={onKeyDown}
            enterKeyHint="next"
            onFocus={(e) => e.target.select()}
            aria-label={`Marks for ${s.name}`}
            aria-invalid={invalid}
          />
          <button
            type="button"
            onClick={() => onChange({ absent: !row.absent, marks: '' })}
            className={`h-9 rounded-full border px-2.5 text-[12px] font-semibold transition ${
              row.absent ? 'border-brand bg-brand text-white' : 'border-ink/15 text-ink-muted hover:border-ink/30 hover:text-ink'
            }`}
            aria-pressed={row.absent}
            title="Mark absent (or type A)"
          >
            AB
          </button>
          <button
            type="button"
            onClick={() => setNote((n) => !n)}
            className={`icon-btn h-9 w-9 md:hidden ${row.remarks ? 'text-ink' : 'text-ink-faint'}`}
            aria-expanded={note}
            aria-label={`${row.remarks ? 'Edit' : 'Add'} remark for ${s.name}`}
          >
            <NotebookPen className="h-4 w-4" strokeWidth={1.8} />
          </button>
        </div>
      </td>
      <td className={`num hidden text-right font-semibold sm:table-cell ${percent !== null && percent < pass ? 'text-danger' : ''}`}>
        {percent === null ? <span className="text-ink-faint">—</span> : `${round1(percent)}%`}
      </td>
      <td className="hidden text-center font-semibold sm:table-cell">{percent === null ? '' : grade(percent)}</td>
      <td className="hidden md:table-cell">
        <input
          className="input h-9 py-1 text-[13px]"
          value={row.remarks}
          onChange={(e) => onChange({ remarks: e.target.value })}
          placeholder="Optional note for the report card"
          aria-label={`Remarks for ${s.name}`}
        />
      </td>
    </tr>
    {note && (
      <tr className="md:hidden">
        <td colSpan={6} className="pt-0">
          <input
            autoFocus
            className="input h-9 py-1 text-[13px]"
            value={row.remarks}
            onChange={(e) => onChange({ remarks: e.target.value })}
            onKeyDown={(e) => e.key === 'Enter' && setNote(false)}
            placeholder={`Remark for ${s.name.split(' ')[0]}`}
            aria-label={`Remarks for ${s.name}`}
          />
        </td>
      </tr>
    )}
    </Fragment>
  );
}

function ImportModal({
  open,
  onClose,
  exam,
  roster,
  late,
  onApply,
}: {
  open: boolean;
  onClose: () => void;
  exam: Exam;
  roster: Student[];
  late: Student[];
  onApply: (items: { studentId: string; marks: number | null; absent: boolean; remarks?: string }[]) => void;
}) {
  const [text, setText] = useState('');

  useEffect(() => {
    if (open) setText('');
  }, [open]);

  const preview = useMemo(() => parseMarks(text, roster, exam.maxMarks, late), [text, roster, late, exam.maxMarks]);

  function template() {
    const lines = ['Student ID,Name,Marks,Remarks', ...roster.map((s) => [s.code, s.name, '', ''].map(csvEscape).join(','))];
    downloadFile(`${slugify(exam.name)}-marks-template.csv`, lines.join('\n'));
  }

  async function onFile(f: File | undefined) {
    if (!f) return;
    // Strip the BOM our own template carries so the first ID still matches.
    setText((await f.text()).replace(/^﻿/, ''));
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Import marks"
      description={`Paste from Excel, upload a CSV or load a Google Sheet: student ID or name, then marks out of ${exam.maxMarks} (or AB), then an optional remark. Extra columns are fine.`}
      size="lg"
      footer={
        <>
          <button className="btn-ghost btn-sm mr-auto" onClick={template}>
            <FileDown className="h-4 w-4" strokeWidth={1.8} />
            Template
          </button>
          <button className="btn-ghost btn-sm" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn-primary btn-sm"
            disabled={!preview.ok.length}
            onClick={() => {
              onApply(preview.ok);
              onClose();
            }}
          >
            Fill {preview.ok.length || ''} rows
          </button>
        </>
      }
    >
      <textarea
        className="input num min-h-[160px] font-mono text-[13px]"
        placeholder={`${roster[0]?.code ?? 'STU-1024'}, 82, Good effort\n${roster[1]?.code ?? 'STU-1025'}, AB`}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1">
        <label className="inline-flex cursor-pointer items-center gap-1.5 text-[13px] font-medium text-ink hover:underline">
          <Upload className="h-4 w-4" strokeWidth={1.8} />
          Upload .csv file
          <input type="file" accept=".csv,text/csv,text/plain" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
        </label>
        <GoogleSheetImport onLoaded={setText} />
      </div>
      {text.trim() && preview.ok.length === 0 && preview.bad.length > 0 && (
        <p className="mt-3 rounded-2xl bg-cream-soft p-3 text-[13px] text-ink-soft">
          Nothing matched. Easiest way: click <strong>Template</strong> below — it downloads this exam’s student list with a <strong>Marks</strong> column. Fill
          in the marks in Excel or Google Sheets (File → Import), then upload it or load the sheet’s link here.
        </p>
      )}
      {text.trim() && (
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-ink/10 p-3">
            <div className="text-[13px] font-semibold text-green">{preview.ok.length} ready</div>
            <ul className="mt-1 max-h-40 overflow-y-auto text-[12px] text-ink-soft">
              {preview.ok.map((r) => (
                <li key={r.studentId} className="flex justify-between py-0.5">
                  <span className="truncate">{r.name}</span>
                  <span className="num font-semibold">{r.absent ? 'AB' : r.marks}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-2xl border border-ink/10 p-3">
            <div className={`text-[13px] font-semibold ${preview.bad.length ? 'text-danger' : 'text-ink-muted'}`}>{preview.bad.length} skipped</div>
            <ul className="mt-1 max-h-40 overflow-y-auto text-[12px] text-ink-muted">
              {preview.bad.map((r, i) => (
                <li key={i} className="py-0.5">
                  <span className="font-mono text-ink-soft">{r.line.slice(0, 28)}</span> — {r.reason}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </Modal>
  );
}
