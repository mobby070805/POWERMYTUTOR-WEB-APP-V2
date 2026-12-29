'use client';

import { FileDown, Upload } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { Field } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';
import { academicYearStart, csvEscape, downloadFile, phoneKey, plural, slugify } from '@/lib/format';
import { useStore, type NewStudent } from '@/lib/store';
import { useTerms } from '@/lib/terms';
import type { Batch, ClassLevel } from '@/lib/types';

type Col = 'name' | 'class' | 'batch' | 'roll' | 'parentName' | 'phone' | 'email' | 'joined';

/** Header words people actually use in their registers, per column. */
const ALIASES: Record<Col, RegExp> = {
  name: /^(student('?s)?\s*)?(full\s*)?name$|^student$/,
  class: /^(class|std|standard|grade|year|form|level)$/,
  batch: /^(batch|section|slot|timing)$/,
  roll: /^roll(\s*(no|number|#))?\.?$/,
  parentName: /^(parent|father|mother|guardian)('?s)?(\s*name)?$/,
  phone: /^(parent('?s)?\s*)?(phone|mobile|contact|whatsapp|cell)(\s*(no|number))?\.?$/,
  email: /^(parent('?s)?\s*)?e-?mail(\s*id)?$/,
  joined: /^(joined|joining|admission|admitted)(\s*(on|date))?$|^date\s*of\s*(joining|admission)$/,
};

/** Without a header row, columns are read in this order. */
const DEFAULT_ORDER: Col[] = ['name', 'parentName', 'phone', 'email'];

const ROMAN: Record<string, number> = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10, xi: 11, xii: 12 };

/** "Class VIII", "8th", "Std 8", "viii" → "8"; other names are compared as written. */
function classKey(s: string) {
  const t = s.toLowerCase().replace(/\b(class|std|standard|grade|year|form|level)\b\.?/g, '').replace(/(st|nd|rd|th)\b/g, '').trim();
  if (ROMAN[t]) return String(ROMAN[t]);
  if (/^\d+$/.test(t)) return String(Number(t));
  return s.toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Splits CSV or tab-separated text (pasted from Excel / Google Sheets), honouring quoted cells. */
function parseTable(text: string): string[][] {
  const delim = text.split('\n', 1)[0].includes('\t') ? '\t' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === delim) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell.trim());
      if (row.some(Boolean)) rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

/** Accepts 2026-06-15, 15-06-2026 or 15/06/2026. */
function parseDate(s: string) {
  if (!s) return '';
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return null;
}

interface PreviewRow {
  line: number;
  name: string;
  item?: NewStudent;
  batch?: Batch;
  cls?: ClassLevel;
  problem?: string;
  warning?: string;
}

export function BulkStudentsForm({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { classes, batches, students, addStudents, center } = useStore();
  const terms = useTerms();
  const toast = useToast();
  const [text, setText] = useState('');
  const [classId, setClassId] = useState('');
  const [batchId, setBatchId] = useState('');

  useEffect(() => {
    if (!open) return;
    setText('');
    setClassId(classes[0]?.id ?? '');
    setBatchId(batches.find((b) => b.classId === classes[0]?.id)?.id ?? '');
    // Reset only when opening, so pasted text survives any background data change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const classBatches = batches.filter((b) => b.classId === classId);

  const preview = useMemo(() => {
    const table = parseTable(text.replace(/^﻿/, ''));
    if (!table.length) return { rows: [] as PreviewRow[], mapped: [] as Col[], header: false };

    // Map columns from a header row if there is one.
    const head = table[0].map((h) => h.toLowerCase().replace(/[_*:]/g, ' ').replace(/\s+/g, ' ').trim());
    const cols = head.map((h) => (h === terms.level ? ('class' as Col) : (Object.keys(ALIASES) as Col[]).find((c) => ALIASES[c].test(h))));
    const header = cols.filter(Boolean).length >= 2 || cols[0] === 'name';
    const mapping: (Col | undefined)[] = header ? cols : DEFAULT_ORDER;
    const body = header ? table.slice(1) : table;

    const classByKey = new Map(classes.map((c) => [classKey(c.name), c]));
    const existing = new Set(students.map((s) => `${s.name.trim().toLowerCase()}|${phoneKey(s.parentPhone)}`));
    const seen = new Set<string>();
    const seats = new Map(batches.map((b) => [b.id, students.filter((s) => s.batchId === b.id && s.status === 'active').length]));
    const defaultBatch = batches.find((b) => b.id === batchId);

    const rows = body.map((cells, i): PreviewRow => {
      const get = (c: Col) => {
        const idx = mapping.indexOf(c);
        return idx >= 0 ? (cells[idx] ?? '').trim() : '';
      };
      const name = get('name').replace(/\s+/g, ' ');
      const line = i + (header ? 2 : 1);
      if (!name) return { line, name: cells.join(' ').slice(0, 30) || '(blank)', problem: 'No name' };

      let cls = classes.find((c) => c.id === classId);
      const clsText = get('class');
      if (clsText) {
        cls = classByKey.get(classKey(clsText));
        if (!cls) return { line, name, problem: `No ${terms.level} “${clsText}”` };
      }
      if (!cls) return { line, name, problem: `Pick a ${terms.level}` };

      const inClass = batches.filter((b) => b.classId === cls!.id);
      const batchText = get('batch');
      let batch: Batch | undefined;
      if (batchText) {
        batch = inClass.find((b) => b.name.toLowerCase() === batchText.toLowerCase());
        if (!batch) return { line, name, cls, problem: `No batch “${batchText}” in ${cls.name}` };
      } else if (defaultBatch?.classId === cls.id) batch = defaultBatch;
      else if (inClass.length === 1) batch = inClass[0];
      if (!batch) return { line, name, cls, problem: inClass.length ? `Which ${cls.name} batch?` : `${cls.name} has no batch yet` };

      const joined = parseDate(get('joined'));
      if (joined === null) return { line, name, cls, batch, problem: `Date “${get('joined')}” not understood` };

      const phone = get('phone');
      const key = `${name.toLowerCase()}|${phoneKey(phone)}`;
      if (existing.has(key)) return { line, name, cls, batch, problem: 'Already a student' };
      if (seen.has(key)) return { line, name, cls, batch, problem: 'Listed twice' };
      seen.add(key);

      const warnings: string[] = [];
      if (phone && phoneKey(phone).length < 10) warnings.push('phone looks short');
      if (!phone) warnings.push('no parent phone');
      const taken = (seats.get(batch.id) ?? 0) + 1;
      seats.set(batch.id, taken);
      if (taken > batch.capacity) warnings.push(`${batch.name} over ${batch.capacity} seats`);

      return {
        line,
        name,
        cls,
        batch,
        warning: warnings.join(', ') || undefined,
        item: {
          name,
          classId: cls.id,
          batchId: batch.id,
          rollNumber: get('roll'),
          parentName: get('parentName'),
          parentPhone: phone,
          parentEmail: get('email'),
          // Blank = already studying: counted from the start of the year, so earlier tests include them.
          joinedOn: joined || academicYearStart(center.activeYear),
        },
      };
    });
    return { rows, mapped: Array.from(new Set(mapping.filter(Boolean))) as Col[], header };
  }, [text, classes, batches, students, classId, batchId, terms.level, center.activeYear]);

  const ready = preview.rows.filter((r) => r.item);
  const skipped = preview.rows.filter((r) => r.problem);
  const needsDefault = !preview.mapped.includes('class') || !preview.mapped.includes('batch');

  function template() {
    const b = batches[0];
    const lines = [
      `Name,${terms.Level},Batch,Roll,Parent name,Parent phone,Parent email,Joined`,
      ['Aarav Kumar', classes.find((c) => c.id === b?.classId)?.name ?? 'Class VIII', b?.name ?? 'Evening', '', 'Suresh Kumar', '98400 12345', 'suresh@gmail.com', '']
        .map(csvEscape)
        .join(','),
    ];
    downloadFile(`${slugify(center.name)}-students-template.csv`, lines.join('\n'));
  }

  async function onFile(f: File | undefined) {
    if (!f) return;
    if (/\.xlsx?$/i.test(f.name)) {
      toast('Excel files: open it, select the rows and paste here — or save it as CSV first.', 'error');
      return;
    }
    setText(await f.text());
  }

  const LABEL: Record<Col, string> = {
    name: 'Name',
    class: terms.Level,
    batch: 'Batch',
    roll: 'Roll',
    parentName: 'Parent',
    phone: 'Phone',
    email: 'Email',
    joined: 'Joined',
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add students in bulk"
      description="Copy the rows from Excel or Google Sheets and paste them below, or upload a CSV. Include a header row so each column is recognised."
      size="xl"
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
            disabled={!ready.length}
            onClick={() => {
              const added = addStudents(ready.map((r) => r.item!));
              toast(`${plural(added.length, 'student')} added${skipped.length ? ` · ${skipped.length} skipped` : ''}`);
              onClose();
            }}
          >
            Add {ready.length ? plural(ready.length, 'student') : 'students'}
          </button>
        </>
      }
    >
      {classes.length === 0 || batches.length === 0 ? (
        <div className="rounded-2xl bg-cream-soft p-4 text-[13px] text-ink-soft">
          Students join a batch, so add a {terms.level} and batch first.{' '}
          <Link href="/batches" onClick={onClose} className="font-semibold text-ink underline">
            Classes & batches
          </Link>
        </div>
      ) : (
        <>
          <textarea
            className="input min-h-[150px] font-mono text-[13px]"
            placeholder={'Name\tClass\tBatch\tParent name\tParent phone\nAarav Kumar\tClass VIII\tEvening\tSuresh Kumar\t98400 12345'}
            value={text}
            onChange={(e) => setText(e.target.value)}
            spellCheck={false}
            aria-label="Student rows"
          />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[13px] font-medium text-ink hover:underline">
              <Upload className="h-4 w-4" strokeWidth={1.8} />
              Upload .csv file
              <input type="file" accept=".csv,.txt,.xlsx,.xls,text/csv,text/plain" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
            </label>
            <span className="text-[12px] text-ink-muted">
              Columns: Name · {terms.Level} · Batch · Roll · Parent name · Parent phone · Parent email · Joined (any order). Leave Joined blank for students already studying.
            </span>
          </div>

          {(needsDefault || !text.trim()) && (
            <div className="mt-4 grid grid-cols-1 gap-3 rounded-2xl border border-ink/10 p-3 sm:grid-cols-[auto_1fr_1fr] sm:items-end">
              <p className="text-[13px] text-ink-soft sm:pb-2.5">
                Rows without a {terms.level} or batch go to:
              </p>
              <Field label={terms.Level}>
                <select
                  className="select"
                  value={classId}
                  onChange={(e) => {
                    setClassId(e.target.value);
                    setBatchId(batches.find((b) => b.classId === e.target.value)?.id ?? '');
                  }}
                >
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Batch">
                <select className="select" value={batchId} onChange={(e) => setBatchId(e.target.value)}>
                  {classBatches.length === 0 && <option value="">No batches</option>}
                  {classBatches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
          )}

          {preview.rows.length > 0 && (
            <div className="mt-4">
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2 text-[13px]">
                <span>
                  <span className="font-semibold text-green">{ready.length} ready</span>
                  {skipped.length > 0 && <span className="font-semibold text-danger"> · {skipped.length} skipped</span>}
                </span>
                <span className="text-[12px] text-ink-muted">
                  {preview.header ? 'Read columns: ' : 'No header row — read as: '}
                  {preview.mapped.map((c) => LABEL[c]).join(', ')}
                </span>
              </div>
              <div className="max-h-[300px] overflow-auto rounded-2xl border border-ink/10">
                <table className="table-base">
                  <thead className="sticky top-0 bg-white">
                    <tr>
                      <th className="w-12">Row</th>
                      <th>Name</th>
                      <th className="hidden sm:table-cell">{terms.Level} · batch</th>
                      <th className="hidden md:table-cell">Parent</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows.map((r) => (
                      <tr key={r.line}>
                        <td className="num text-ink-muted">{r.line}</td>
                        <td className="font-medium text-ink">{r.name}</td>
                        <td className="hidden text-ink-soft sm:table-cell">
                          {r.cls?.name ?? '—'}
                          {r.batch ? ` · ${r.batch.name}` : ''}
                        </td>
                        <td className="hidden text-ink-soft md:table-cell">
                          {r.item ? [r.item.parentName, r.item.parentPhone].filter(Boolean).join(' · ') || '—' : '—'}
                        </td>
                        <td className="text-[12px]">
                          {r.problem ? (
                            <span className="pill-danger">{r.problem}</span>
                          ) : (
                            <span className="text-ink-soft">
                              <span className="font-semibold text-green">Ready</span>
                              {r.warning && <span className="text-ink-muted"> · {r.warning}</span>}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-2 text-[12px] text-ink-muted">
                Student IDs and roll numbers are given automatically (a Roll column is used if present). Skipped rows aren’t added — fix them and paste
                just those again.
              </p>
            </div>
          )}
        </>
      )}
    </Modal>
  );
}
