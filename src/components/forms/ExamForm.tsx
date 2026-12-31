'use client';

import { useEffect, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { Field } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';
import { examHasMarks } from '@/lib/analytics';
import Link from 'next/link';
import { academicYearFor, addDays, todayISO } from '@/lib/format';
import { useStore } from '@/lib/store';
import { appApi, useIsSchool } from '@/lib/appApi';
import { useTerms } from '@/lib/terms';
import type { Exam } from '@/lib/types';

const NEW_TYPE = '__new__';

type Draft = {
  name: string;
  groupId: string;
  classId: string;
  batchIds: string[];
  subjectId: string;
  date: string;
  maxMarks: string;
  syllabus: string;
  instructions: string;
};

export function ExamForm({
  open,
  onClose,
  exam,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  exam?: Exam | null;
  onSaved?: (e: Exam) => void;
}) {
  const { activeGroups, groups, classes, batches, subjects, exams, saveExam, saveGroup, markIndex } = useStore();
  const terms = useTerms();
  const toast = useToast();
  const [d, setD] = useState<Draft>(blank());
  const [errors, setErrors] = useState<Partial<Record<keyof Draft, string>>>({});
  // null = picking from the list; a string = typing a new exam type.
  const [newType, setNewType] = useState<string | null>(null);
  const locked = !!exam && examHasMarks(exam.id, markIndex);
  // Schools: which term the exam counts for. "test" = a class test (not in the term result).
  const isSchool = useIsSchool();
  const [schoolTerms, setSchoolTerms] = useState<string[]>([]);
  const [counts, setCounts] = useState('test');

  function blank(): Draft {
    return {
      name: '',
      groupId: activeGroups[0]?.id ?? '',
      classId: classes[0]?.id ?? '',
      batchIds: [],
      subjectId: subjects[0]?.id ?? '',
      date: addDays(todayISO(), 7),
      maxMarks: '100',
      syllabus: '',
      instructions: '',
    };
  }

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setNewType(null);
    setD(
      exam
        ? {
            name: exam.name,
            groupId: exam.groupId,
            classId: exam.classId,
            batchIds: exam.batchIds,
            subjectId: exam.subjectId,
            date: exam.date,
            maxMarks: String(exam.maxMarks),
            syllabus: exam.syllabus,
            instructions: exam.instructions ?? '',
          }
        : blank(),
    );
    setCounts('test');
    if (!isSchool) return;
    appApi<{ school: { terms: string[] } | null }>('/api/app/owner/school')
      .then((r) => {
        const t = r.school?.terms ?? [];
        setSchoolTerms(t);
        if (exam) {
          appApi<{ meta: { term: string; kind: string } | null }>(`/api/app/owner/exams?examId=${encodeURIComponent(exam.id)}`)
            .then((m) => setCounts(m.meta ? (m.meta.kind === 'term' ? `term:${m.meta.term}` : `test:${m.meta.term}`) : 'test'))
            .catch(() => undefined);
        } else if (t[0]) setCounts(`test:${t[0]}`);
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, exam, isSchool]);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((p) => ({ ...p, [k]: v }));
  const missing = [
    classes.length === 0 && { label: `a ${terms.level}`, href: '/batches' },
    subjects.length === 0 && { label: 'a subject', href: '/subjects' },
  ].filter(Boolean) as { label: string; href: string }[];

  function addType() {
    const name = (newType ?? '').trim();
    if (!name) return setNewType(null);
    // Reuse an existing type with the same name instead of making a duplicate.
    const same = groups.find((g) => g.name.trim().toLowerCase() === name.toLowerCase());
    const g = same ? saveGroup({ ...same, status: 'active' }) : saveGroup({ name });
    set('groupId', g.id);
    setErrors((e) => ({ ...e, groupId: undefined }));
    setNewType(null);
    toast(same ? `Using ${g.name}` : `${g.name} added as an exam type`);
  }
  const classBatches = batches.filter((b) => b.classId === d.classId);
  const group = groups.find((g) => g.id === d.groupId);
  const inGroup = exams.filter((e) => e.groupId === d.groupId && e.classId === d.classId && e.id !== exam?.id).length;

  function suggestName() {
    if (!group) return '';
    return `${group.name} ${String(inGroup + 1).padStart(2, '0')}`;
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: typeof errors = {};
    const max = Number(d.maxMarks);
    if (!d.name.trim()) errs.name = 'Give the exam a name.';
    if (!d.groupId) errs.groupId = 'Pick an exam type, or choose “+ New exam type”.';
    if (!d.classId) errs.classId = `Add a ${terms.level} first.`;
    if (!d.subjectId) errs.subjectId = 'Add a subject first.';
    if (!d.date) errs.date = 'Pick a date.';
    if (!Number.isFinite(max) || max <= 0 || max > 1000) errs.maxMarks = 'Enter a number from 1 to 1000.';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    const saved = saveExam({
      id: exam?.id,
      name: d.name,
      groupId: d.groupId,
      classId: d.classId,
      batchIds: d.batchIds,
      subjectId: d.subjectId,
      date: d.date,
      maxMarks: max,
      syllabus: d.syllabus,
      instructions: d.instructions,
    });
    if (isSchool && counts.includes(':')) {
      const [kind, ...rest] = counts.split(':');
      appApi('/api/app/owner/exams', { method: 'POST', body: { action: 'meta', examId: saved.id, term: rest.join(':'), kind } }).catch(() =>
        toast('Couldn’t save the term. Open the exam and try again.'),
      );
    }
    toast(exam ? 'Exam updated' : `${saved.name} scheduled`);
    onSaved?.(saved);
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={exam ? 'Edit exam' : 'Schedule an exam'}
      description={`Counts towards academic year ${academicYearFor(d.date || todayISO())}`}
      size="lg"
      footer={
        <>
          <button type="button" className="btn-ghost btn-sm" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="exam-form" className="btn-primary btn-sm">
            {exam ? 'Save changes' : 'Schedule exam'}
          </button>
        </>
      }
    >
      {missing.length > 0 && (
        <div className="mb-4 rounded-2xl bg-cream-soft p-3.5 text-[13px] text-ink-soft">
          <span className="font-semibold text-ink">Before scheduling, add: </span>
          {missing.map((m, i) => (
            <span key={m.href}>
              {i > 0 && ', '}
              <Link href={m.href} onClick={onClose} className="font-semibold text-ink underline">
                {m.label}
              </Link>
            </span>
          ))}
        </div>
      )}
      <form id="exam-form" onSubmit={submit} className="grid grid-cols-2 gap-4" noValidate>
        {newType === null ? (
          <Field label="Exam type" error={errors.groupId} className="col-span-2 sm:col-span-1">
            <select
              className="select"
              value={d.groupId}
              onChange={(e) => (e.target.value === NEW_TYPE ? setNewType('') : set('groupId', e.target.value))}
            >
              {activeGroups.length === 0 && <option value="">No exam types yet</option>}
              {activeGroups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
              <option value={NEW_TYPE}>+ New exam type…</option>
            </select>
          </Field>
        ) : (
          <Field label="New exam type" error={errors.groupId} hint="Saved for future exams too" className="col-span-2 sm:col-span-1">
            <div className="flex gap-2">
              <input
                autoFocus
                className="input"
                value={newType}
                onChange={(e) => setNewType(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addType();
                  }
                  if (e.key === 'Escape') {
                    e.stopPropagation();
                    setNewType(null);
                  }
                }}
                placeholder="e.g. Weekly test"
              />
              <button type="button" className="btn-ink btn-sm" onClick={addType}>
                Add
              </button>
            </div>
          </Field>
        )}
        <Field label="Subject" error={errors.subjectId} className="col-span-2 sm:col-span-1">
          <select className="select" value={d.subjectId} onChange={(e) => set('subjectId', e.target.value)}>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </Field>
        {isSchool && schoolTerms.length > 0 && (
          <Field label="Counts for" className="col-span-2" hint="Term exams add up to the term result. Class tests don’t.">
            <select className="select" value={counts} onChange={(e) => setCounts(e.target.value)}>
              {schoolTerms.map((t) => (
                <option key={`term:${t}`} value={`term:${t}`}>
                  {t} exam
                </option>
              ))}
              {schoolTerms.map((t) => (
                <option key={`test:${t}`} value={`test:${t}`}>
                  Class test · {t}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Exam name" error={errors.name} className="col-span-2">
          <div className="flex gap-2">
            <input
              className={`input ${errors.name ? 'input-error' : ''}`}
              value={d.name}
              onChange={(e) => set('name', e.target.value)}
              placeholder={suggestName() || 'e.g. Unit test 04'}
            />
            {!d.name && group && (
              <button type="button" className="btn-ghost btn-sm" onClick={() => set('name', suggestName())}>
                Use “{suggestName()}”
              </button>
            )}
          </div>
        </Field>
        <Field label={terms.Level} error={errors.classId} className="col-span-2 sm:col-span-1">
          <select
            className="select"
            value={d.classId}
            disabled={locked}
            onChange={(e) => setD((p) => ({ ...p, classId: e.target.value, batchIds: [] }))}
          >
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Date" error={errors.date} className="col-span-1">
          <input className="input" type="date" value={d.date} onChange={(e) => set('date', e.target.value)} />
        </Field>
        <Field label="Maximum marks" error={errors.maxMarks} className="col-span-1" hint={locked ? 'Locked — marks are entered.' : undefined}>
          <input
            className={`input num ${errors.maxMarks ? 'input-error' : ''}`}
            inputMode="numeric"
            value={d.maxMarks}
            disabled={locked}
            onChange={(e) => set('maxMarks', e.target.value.replace(/[^\d]/g, ''))}
          />
        </Field>
        <div className="col-span-2">
          <span className="label">{isSchool ? 'Sections sitting this exam' : 'Batches sitting this exam'}</span>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={locked}
              onClick={() => set('batchIds', [])}
              className={`pill border px-3 py-1 text-[13px] ${d.batchIds.length === 0 ? 'border-brand bg-brand text-white' : 'border-ink/15 text-ink-soft hover:border-ink/30'}`}
            >
              {isSchool ? 'All sections' : 'All batches'}
            </button>
            {classBatches.map((b) => {
              const on = d.batchIds.includes(b.id);
              return (
                <button
                  key={b.id}
                  type="button"
                  disabled={locked}
                  onClick={() => set('batchIds', on ? d.batchIds.filter((x) => x !== b.id) : [...d.batchIds, b.id])}
                  className={`pill border px-3 py-1 text-[13px] ${on ? 'border-brand bg-brand text-white' : 'border-ink/15 text-ink-soft hover:border-ink/30'}`}
                >
                  {b.name}
                </button>
              );
            })}
          </div>
        </div>
        <Field label="Syllabus / portion" className="col-span-2">
          <input className="input" value={d.syllabus} onChange={(e) => set('syllabus', e.target.value)} placeholder="e.g. Chapter 11: Mensuration" />
        </Field>
        <Field label="Instructions (optional)" className="col-span-2">
          <textarea
            className="input min-h-[72px]"
            value={d.instructions}
            onChange={(e) => set('instructions', e.target.value)}
            placeholder="e.g. Section A: 10 MCQs. Calculators not allowed."
          />
        </Field>
      </form>
    </Modal>
  );
}
