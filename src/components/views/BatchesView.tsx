'use client';

import { BookOpen, CalendarCheck, Clock, Copy, Layers, MapPin, Pencil, Plus, UserRound, Video, Wifi } from 'lucide-react';
import { BatchWizard } from '@/components/batches/BatchWizard';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ConfirmDialog, Modal } from '@/components/ui/Modal';
import { EmptyState, Field, PageHeader, ProgressBar, ScoreText } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';
import { averageOf } from '@/lib/analytics';
import { WEEKDAY_SHORT, WEEK_ORDER, formatRupees, formatTime, plural } from '@/lib/format';
import { currencyLabel } from '@/lib/region';
import { InfoTip } from '@/components/ui/InfoTip';
import { pooledAttendance } from '@/lib/insights';
import { useStore } from '@/lib/store';
import { useAcademyMode } from '@/lib/appApi';
import { LEVEL_SYSTEMS, useTerms, type Terms } from '@/lib/terms';
import type { Batch, BatchMode, ClassLevel } from '@/lib/types';

export function BatchesView() {
  const { classes, batches, students, summaries, teacherById, subjectById, attendanceStats, center, deleteClass } = useStore();
  const t = useTerms();
  const toast = useToast();
  // Karate, football…: no marks, so no averages or school words.
  const academyMode = useAcademyMode();
  const marks = !academyMode || academyMode.marks;
  const [classForm, setClassForm] = useState<{ open: boolean; cls: ClassLevel | null }>({ open: false, cls: null });
  const [batchForm, setBatchForm] = useState<{ open: boolean; batch: Batch | null; classId: string }>({ open: false, batch: null, classId: '' });
  const [removeClass, setRemoveClass] = useState<ClassLevel | null>(null);
  const [wizard, setWizard] = useState<{ open: boolean; classId: string; resume: boolean }>({ open: false, classId: '', resume: false });

  // Coming back from Google sign-in mid-wizard: reopen it with the saved progress.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get('wizard') !== 'resume') return;
    setWizard({ open: true, classId: '', resume: true });
    const g = url.searchParams.get('google');
    if (g === 'connected') toast('Google Calendar connected — carry on where you left off');
    else if (g && g !== 'connected') toast('Google wasn’t connected. You can still create the batch.', 'info');
    ['wizard', 'google', 'reason'].forEach((k) => url.searchParams.delete(k));
    window.history.replaceState(null, '', url.toString());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    // Scroll to a batch linked from search (/batches#id).
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (id) document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, []);

  return (
    <div>
      <PageHeader
        title={`${t.Levels} & batches`}
        description={
          <span className="inline-flex flex-wrap items-center gap-x-1.5">
            {plural(classes.length, t.level, t.levels)} · {plural(batches.length, 'batch', 'batches')}
            <InfoTip label={`What are ${t.levels} and batches?`}>
              <LevelsExplainer t={t} />
            </InfoTip>
          </span>
        }
        actions={
          <>
            <button className="btn-ghost btn-sm" onClick={() => setClassForm({ open: true, cls: null })}>
              <Plus className="h-4 w-4" strokeWidth={1.8} />
              Add {t.level}
            </button>
            <button
              className="btn-primary btn-sm"
              disabled={!classes.length}
              onClick={() => setWizard({ open: true, classId: classes[0]?.id ?? '', resume: false })}
            >
              <Plus className="h-4 w-4" strokeWidth={2} />
              Add batch
            </button>
          </>
        }
      />

      {classes.length === 0 && (
        <div className="card">
          <EmptyState
            icon={Layers}
            title={`Start with your ${t.levels}`}
            description={
              marks
                ? `A ${t.level} is the school level a student is in (e.g. ${t.Level} 8). Batches are the groups or time slots students attend within it. Not called “${t.level}” where you are? You can choose Grade, Year, Standard or your own word.`
                : `Group your students first, e.g. Kids or Adults. Batches are the time slots inside each group. You can use your own word for it.`
            }
            action={
              <button className="btn-primary btn-sm" onClick={() => setClassForm({ open: true, cls: null })}>
                Add {t.levels}
              </button>
            }
          />
        </div>
      )}

      <div className="space-y-8">
        {classes.map((cls) => {
          const clsBatches = batches.filter((b) => b.classId === cls.id);
          const clsStudents = students.filter((s) => s.classId === cls.id && s.status === 'active');
          const avg = averageOf(clsStudents.map((s) => summaries.get(s.id)?.average));
          return (
            <section key={cls.id}>
              <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-bold tracking-tight sm:text-xl">{cls.name}</h2>
                  <p className="text-[13px] text-ink-muted">
                    {cls.description ? `${cls.description} · ` : ''}
                    {plural(clsStudents.length, 'student')}
                    {marks && ` · ${t.level} average ${avg === null ? '—' : `${avg}%`}`}
                  </p>
                </div>
                <div className="flex gap-1">
                  <button className="btn-ghost btn-sm" onClick={() => setWizard({ open: true, classId: cls.id, resume: false })}>
                    <Plus className="h-4 w-4" strokeWidth={1.8} />
                    Batch
                  </button>
                  <button className="icon-btn" onClick={() => setClassForm({ open: true, cls })} aria-label={`Edit ${cls.name}`}>
                    <Pencil className="h-4 w-4" strokeWidth={1.8} />
                  </button>
                </div>
              </div>

              {clsBatches.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-ink/15 p-6 text-center text-sm text-ink-muted">
                  No batches yet.{' '}
                  <button className="font-semibold text-ink underline" onClick={() => setRemoveClass(cls)}>
                    Remove {t.level}
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4">
                  {clsBatches.map((b) => {
                    const bStudents = clsStudents.filter((s) => s.batchId === b.id);
                    const bAvg = averageOf(bStudents.map((s) => summaries.get(s.id)?.average));
                    const bAtt = pooledAttendance(bStudents.map((s) => s.id), attendanceStats);
                    const subjectNames = b.subjectIds.map((id) => subjectById.get(id)?.name).filter(Boolean);
                    return (
                      <div key={b.id} id={b.id} className="card-link group relative flex h-full flex-col p-3.5 sm:p-5">
                        <Link href={`/students?class=${cls.id}&batch=${b.id}`} className="absolute inset-0 rounded-[inherit]" aria-label={`${b.name} students`} />
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="font-display text-[15px] font-bold leading-snug tracking-tight">{b.name}</h3>
                          <button
                            className="icon-btn relative z-10 -mr-2 -mt-2 h-8 w-8"
                            onClick={() => setBatchForm({ open: true, batch: b, classId: b.classId })}
                            aria-label={`Edit ${b.name}`}
                          >
                            <Pencil className="h-3.5 w-3.5" strokeWidth={1.8} />
                          </button>
                        </div>
                        <div className="mt-2 space-y-1 text-[12px] text-ink-muted sm:text-[13px]">
                          <p className="flex items-center gap-1.5">
                            <Clock className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
                            <span className="truncate">
                              {formatTime(b.startTime)} – {formatTime(b.endTime)}
                            </span>
                          </p>
                          <p className="truncate pl-5">{b.days}</p>
                          <p className="hidden items-center gap-1.5 sm:flex">
                            <UserRound className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
                            <span className="truncate">{teacherById.get(b.teacherId)?.name ?? 'No teacher'}</span>
                          </p>
                          {subjectNames.length > 0 && (
                            <p className="hidden items-center gap-1.5 sm:flex">
                              <BookOpen className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
                              <span className="truncate">{subjectNames.join(', ')}</span>
                            </p>
                          )}
                          {(b.room || b.mode !== 'offline') && (
                            <p className="hidden items-center gap-1.5 sm:flex">
                              {b.mode === 'offline' ? (
                                <MapPin className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
                              ) : (
                                <Wifi className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
                              )}
                              <span className="truncate">
                                {b.mode === 'online' ? 'Online' : b.mode === 'hybrid' ? 'Hybrid' : ''}
                                {b.mode !== 'offline' && b.room ? ' · ' : ''}
                                {b.room}
                              </span>
                            </p>
                          )}
                          {b.meetLink && (
                            <a
                              href={b.meetLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="relative z-10 flex w-fit items-center gap-1.5 font-semibold text-ink hover:underline"
                              title={b.calendarEventId ? 'Google Meet link · on Google Calendar' : 'Class link'}
                            >
                              <Video className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
                              Join class
                            </a>
                          )}
                          {bAtt.percent !== null && (
                            <p className="hidden items-center gap-1.5 sm:flex">
                              <CalendarCheck className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
                              <span className={`num truncate ${bAtt.percent < center.attendanceAlertPercent ? 'text-danger' : ''}`}>
                                {bAtt.percent}% attendance
                              </span>
                            </p>
                          )}
                        </div>
                        {(b.fee > 0 || b.notes) && (
                          <p className="mt-2 hidden truncate text-[12px] text-ink-muted sm:block">
                            {b.fee > 0 && <span className="num font-semibold text-ink">{formatRupees(b.fee)}/mo</span>}
                            {b.fee > 0 && b.notes ? ' · ' : ''}
                            {b.notes}
                          </p>
                        )}
                        <div className="mt-auto pt-4">
                          <div className="mb-1.5 flex items-baseline justify-between text-[12px]">
                            <span className="num text-ink-muted">
                              <span className="font-semibold text-ink">{bStudents.length}</span>/{b.capacity} seats
                            </span>
                            {marks && <ScoreText value={bAvg} pass={center.passPercent} className="text-[13px]" />}
                          </div>
                          <ProgressBar value={bStudents.length} max={b.capacity} tone={bStudents.length >= b.capacity ? 'ink' : 'green'} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}
      </div>

      <BatchWizard
        open={wizard.open}
        classId={wizard.classId}
        resume={wizard.resume}
        onClose={() => setWizard({ open: false, classId: '', resume: false })}
      />
      <ClassForm open={classForm.open} cls={classForm.cls} onClose={() => setClassForm({ open: false, cls: null })} onDelete={(c) => setRemoveClass(c)} />
      <BatchForm
        open={batchForm.open}
        batch={batchForm.batch}
        classId={batchForm.classId}
        onClose={() => setBatchForm({ open: false, batch: null, classId: '' })}
      />
      <ConfirmDialog
        open={!!removeClass}
        onClose={() => setRemoveClass(null)}
        title={`Remove ${removeClass?.name}?`}
        message={`The ${t.level} will be removed. This only works when it has no batches or exams.`}
        confirmLabel="Remove"
        onConfirm={() => {
          if (!removeClass) return;
          const r = deleteClass(removeClass.id);
          toast(r.ok ? `${removeClass.name} removed` : r.message, r.ok ? 'info' : 'error');
        }}
      />
    </div>
  );
}

function LevelsExplainer({ t }: { t: Terms }) {
  return (
    <>
      <span className="block font-semibold text-white">{t.Levels}</span>
      The school level a student studies in — {t.Level} 6, {t.Level} 7… Exams and rankings are per {t.level}.
      <span className="mt-2 block font-semibold text-white">Batches</span>
      Groups inside a {t.level} that meet at different times or days — e.g. Morning, Evening, Weekend. Every student belongs to one batch; attendance is
      taken per batch.
    </>
  );
}

const CUSTOM = 'custom';

function ClassForm({
  open,
  cls,
  onClose,
  onDelete,
}: {
  open: boolean;
  cls: ClassLevel | null;
  onClose: () => void;
  onDelete: (c: ClassLevel) => void;
}) {
  const { classes, center, saveClass, updateCenter } = useStore();
  const t = useTerms();
  const toast = useToast();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  const [mode, setMode] = useState<'range' | 'one'>('range');
  const [systemId, setSystemId] = useState(LEVEL_SYSTEMS[0].id);
  const [custom, setCustom] = useState({ label: '', plural: '' });
  const [from, setFrom] = useState(1);
  const [to, setTo] = useState(12);

  useEffect(() => {
    if (!open) return;
    setName(cls?.name ?? '');
    setDescription(cls?.description ?? '');
    setError('');
    setMode(classes.length ? 'one' : 'range');
    // Start from the naming this center already uses.
    const usesNumbers = classes.some((c) => /\d/.test(c.name));
    const match =
      LEVEL_SYSTEMS.find((s) => s.label === center.levelLabel && (s.label !== 'Class' || (s.id === 'class-number') === usesNumbers)) ??
      (LEVEL_SYSTEMS.some((s) => s.label === center.levelLabel) ? LEVEL_SYSTEMS[0] : undefined);
    setSystemId(match?.id ?? CUSTOM);
    setCustom(match ? { label: '', plural: '' } : { label: center.levelLabel, plural: center.levelLabelPlural });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, cls]);

  const system = LEVEL_SYSTEMS.find((s) => s.id === systemId);
  const label = system ? system.label : custom.label.trim();
  const pluralLabel = system ? system.plural : custom.plural.trim() || (label ? `${label}s` : '');
  const nameFor = system ? system.nameFor : (n: number) => `${label || 'Level'} ${n}`;
  const max = system?.max ?? 12;
  const existing = new Set(classes.map((c) => c.name.trim().toLowerCase()));
  const lo = Math.min(from, to);
  const hi = Math.max(from, to);
  const rangeNames = Array.from({ length: hi - lo + 1 }, (_, i) => nameFor(lo + i));
  const fresh = rangeNames.filter((n) => !existing.has(n.toLowerCase()));

  function applyNaming() {
    if (label && (label !== center.levelLabel || pluralLabel !== center.levelLabelPlural))
      updateCenter({ levelLabel: label, levelLabelPlural: pluralLabel });
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (cls) {
      if (!name.trim()) return setError(`Enter a ${t.level} name.`);
      saveClass({ id: cls.id, name, description });
      toast(`${name.trim()} updated`);
      return onClose();
    }
    if (!label) return setError('Type what you call a level, e.g. Grade.');
    if (mode === 'one') {
      if (!name.trim()) return setError(`Enter a name, e.g. ${nameFor(8)}.`);
      if (existing.has(name.trim().toLowerCase())) return setError('That one already exists.');
      applyNaming();
      saveClass({ name, description });
      toast(`${name.trim()} added`);
      return onClose();
    }
    if (!fresh.length) return setError('All of these already exist.');
    applyNaming();
    fresh.forEach((n) => saveClass({ name: n }));
    toast(`${plural(fresh.length, label.toLowerCase(), pluralLabel.toLowerCase())} added — now add batches to each`);
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={cls ? `Edit ${t.level}` : `Add ${t.levels}`}
      size={cls ? 'sm' : 'lg'}
      footer={
        <>
          {cls && (
            <button
              className="mr-auto text-[13px] font-medium text-danger hover:underline"
              onClick={() => {
                onClose();
                onDelete(cls);
              }}
            >
              Remove
            </button>
          )}
          <button className="btn-ghost btn-sm" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary btn-sm" type="submit" form="class-form">
            {cls ? 'Save' : mode === 'range' ? `Add ${fresh.length || ''} ${(fresh.length === 1 ? label : pluralLabel).toLowerCase() || 'levels'}` : 'Add'}
          </button>
        </>
      }
    >
      <form id="class-form" className="space-y-5" onSubmit={submit}>
        {!cls && (
          <>
            <div>
              <span className="label inline-flex items-center gap-1">
                What do you call them?
                <InfoTip label="About level names">
                  Pick what your country or board uses. Every screen, report card and the parent portal will use this word — e.g. “All grades”,
                  “Grade average”. You can change it later in Settings.
                </InfoTip>
              </span>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {[...LEVEL_SYSTEMS, null].map((s) => {
                  const id = s?.id ?? CUSTOM;
                  const on = id === systemId;
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => {
                        setSystemId(id);
                        setError('');
                        if (s && to > s.max) setTo(s.max);
                      }}
                      className={`rounded-2xl border px-3.5 py-2.5 text-left transition-colors ${on ? 'border-brand bg-brand text-white' : 'border-ink/10 hover:border-ink/30'}`}
                    >
                      <span className="block text-sm font-semibold">{s ? `${s.nameFor(1)}, ${s.nameFor(2)}…` : 'Something else'}</span>
                      <span className={`block truncate text-[12px] ${on ? 'text-white/65' : 'text-ink-muted'}`}>
                        {s ? s.where : 'e.g. Level, Stage, Course'}
                      </span>
                    </button>
                  );
                })}
              </div>
              {systemId === CUSTOM && (
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <Field label="One">
                    <input className="input" value={custom.label} onChange={(e) => setCustom({ ...custom, label: e.target.value })} placeholder="Level" />
                  </Field>
                  <Field label="Many">
                    <input
                      className="input"
                      value={custom.plural}
                      onChange={(e) => setCustom({ ...custom, plural: e.target.value })}
                      placeholder={custom.label ? `${custom.label}s` : 'Levels'}
                    />
                  </Field>
                </div>
              )}
            </div>

            <div>
              <span className="label">Add</span>
              <div className="flex gap-1.5">
                {(
                  [
                    ['range', `Several at once`],
                    ['one', `Just one`],
                  ] as const
                ).map(([v, l]) => (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={mode === v}
                    onClick={() => setMode(v)}
                    className={`pill border px-3 py-1 text-[13px] ${mode === v ? 'border-brand bg-brand text-white' : 'border-ink/15 text-ink-soft hover:border-ink/30'}`}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {!cls && mode === 'range' ? (
          <div>
            <div className="flex items-end gap-3">
              <Field label="From">
                <select className="select w-28" value={from} onChange={(e) => setFrom(Number(e.target.value))}>
                  {Array.from({ length: max }, (_, i) => (
                    <option key={i} value={i + 1}>
                      {nameFor(i + 1).replace(/^\S+\s/, '')}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="To">
                <select className="select w-28" value={Math.min(to, max)} onChange={(e) => setTo(Number(e.target.value))}>
                  {Array.from({ length: max }, (_, i) => (
                    <option key={i} value={i + 1}>
                      {nameFor(i + 1).replace(/^\S+\s/, '')}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {rangeNames.map((n) => {
                const has = existing.has(n.toLowerCase());
                return (
                  <span key={n} className={has ? 'pill-muted line-through' : 'pill-outline'} title={has ? 'Already added' : undefined}>
                    {n}
                  </span>
                );
              })}
            </div>
            {fresh.length < rangeNames.length && <p className="mt-2 text-[12px] text-ink-muted">Crossed-out ones already exist and are skipped.</p>}
            {error && <p className="mt-2 text-[12px] text-danger">{error}</p>}
          </div>
        ) : (
          <>
            <Field label={cls ? `${t.Level} name` : 'Name'} error={error}>
              <input autoFocus className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={`e.g. ${cls ? cls.name : nameFor(8)}`} />
            </Field>
            <Field label="Short description (optional)">
              <input className="input" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. Board exam prep, weekend group" />
            </Field>
          </>
        )}
      </form>
    </Modal>
  );
}

type BatchDraft = {
  name: string;
  classId: string;
  weekdays: number[];
  startTime: string;
  endTime: string;
  teacherId: string;
  subjectIds: string[];
  mode: BatchMode;
  room: string;
  capacity: string;
  fee: string;
  startDate: string;
  notes: string;
  meetLink: string;
};

const MODES: { value: BatchMode; label: string }[] = [
  { value: 'offline', label: 'In person' },
  { value: 'online', label: 'Online' },
  { value: 'hybrid', label: 'Hybrid' },
];

/** Quick picks for the days a batch meets; any combination can still be tapped day by day. */
const DAY_PRESETS: { label: string; days: number[] }[] = [
  { label: 'Mon – Fri', days: [1, 2, 3, 4, 5] },
  { label: 'Mon – Sat', days: [1, 2, 3, 4, 5, 6] },
  { label: 'Mon, Wed, Fri', days: [1, 3, 5] },
  { label: 'Tue, Thu, Sat', days: [2, 4, 6] },
  { label: 'Weekends', days: [6, 0] },
];

function draftFrom(b: Batch): BatchDraft {
  return {
    name: b.name,
    classId: b.classId,
    weekdays: b.weekdays,
    startTime: b.startTime,
    endTime: b.endTime,
    teacherId: b.teacherId,
    subjectIds: b.subjectIds,
    mode: b.mode,
    room: b.room,
    capacity: String(b.capacity),
    fee: b.fee ? String(b.fee) : '',
    startDate: b.startDate,
    notes: b.notes,
    meetLink: b.meetLink ?? '',
  };
}

const chip = (on: boolean) =>
  `pill border px-3 py-1 text-[13px] ${on ? 'border-brand bg-brand text-white' : 'border-ink/15 text-ink-soft hover:border-ink/30'}`;

function BatchForm({ open, batch, classId, onClose }: { open: boolean; batch: Batch | null; classId: string; onClose: () => void }) {
  const { classes, teachers, subjects, saveBatch, deleteBatch } = useStore();
  const t = useTerms();
  const toast = useToast();
  const blank = (): BatchDraft => ({
    name: '',
    classId,
    weekdays: [1, 2, 3, 4, 5],
    startTime: '17:00',
    endTime: '19:00',
    teacherId: teachers[0]?.id ?? '',
    subjectIds: subjects.length === 1 ? [subjects[0].id] : [],
    mode: 'offline',
    room: '',
    capacity: '30',
    fee: '',
    startDate: '',
    notes: '',
    meetLink: '',
  });
  const [d, setD] = useState<BatchDraft>(blank);
  // Set when "Duplicate" turns an existing batch into a new one.
  const [copyOf, setCopyOf] = useState<Batch | null>(null);
  const [error, setError] = useState('');
  const editing = batch && !copyOf;

  useEffect(() => {
    if (!open) return;
    setError('');
    setCopyOf(null);
    setD(batch ? draftFrom(batch) : blank());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, batch, classId]);

  const set = <K extends keyof BatchDraft>(k: K, v: BatchDraft[K]) => setD((p) => ({ ...p, [k]: v }));
  const toggle = (list: number[] | string[], v: number | string) =>
    (list as (number | string)[]).includes(v) ? (list as (number | string)[]).filter((x) => x !== v) : [...list, v];

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'Edit batch' : copyOf ? `Copy of ${copyOf.name}` : 'Add batch'}
      description={copyOf ? 'Same timing and settings — change what differs, e.g. the name, time or teacher. Students are not copied.' : undefined}
      size="lg"
      footer={
        <>
          {editing && (
            <div className="mr-auto flex items-center gap-4">
              <button
                type="button"
                className="text-[13px] font-medium text-danger hover:underline"
                onClick={() => {
                  const r = deleteBatch(batch.id);
                  toast(r.ok ? 'Batch removed' : r.message, r.ok ? 'info' : 'error');
                  if (r.ok) onClose();
                }}
              >
                Remove
              </button>
              <button
                type="button"
                className="inline-flex items-center gap-1 text-[13px] font-medium text-ink-soft hover:text-ink"
                onClick={() => {
                  setCopyOf(batch);
                  setD((p) => ({ ...p, name: `${p.name} 2` }));
                }}
              >
                <Copy className="h-3.5 w-3.5" strokeWidth={1.8} />
                Duplicate
              </button>
            </div>
          )}
          <button className="btn-ghost btn-sm" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary btn-sm" type="submit" form="batch-form">
            {copyOf ? 'Create batch' : 'Save'}
          </button>
        </>
      }
    >
      <form
        id="batch-form"
        className="grid grid-cols-2 gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!d.name.trim()) return setError('Enter a batch name.');
          if (!d.weekdays.length) return setError('Pick at least one day.');
          if (d.endTime <= d.startTime) return setError('End time must be after start time.');
          saveBatch({
            id: editing ? batch.id : undefined,
            ...d,
            capacity: Math.max(1, Number(d.capacity) || 30),
            fee: Number(d.fee) || 0,
          });
          toast(editing ? 'Batch updated' : `${d.name.trim()} batch added`);
          onClose();
        }}
      >
        <Field
          label="Batch name"
          error={error}
          className="col-span-2 sm:col-span-1"
          info={`A group of students inside a ${t.level} that meets together — usually named by time (Morning, Evening) or purpose (Weekend, Crash course, Batch B). Make as many as you need.`}
        >
          <input autoFocus className="input" value={d.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Evening, Batch B" />
        </Field>
        <Field label={t.Level} className="col-span-2 sm:col-span-1">
          <select className="select" value={d.classId} onChange={(e) => set('classId', e.target.value)}>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>

        <div className="col-span-2">
          <span className="label">Days</span>
          <div className="flex flex-wrap gap-1.5">
            {WEEK_ORDER.map((w) => (
              <button
                key={w}
                type="button"
                aria-pressed={d.weekdays.includes(w)}
                onClick={() => set('weekdays', toggle(d.weekdays, w) as number[])}
                className={`h-9 w-12 rounded-full border text-[13px] font-medium ${
                  d.weekdays.includes(w) ? 'border-brand bg-brand text-white' : 'border-ink/15 text-ink-soft hover:border-ink/30'
                }`}
              >
                {WEEKDAY_SHORT[w]}
              </button>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-ink-muted">
            <span>Quick pick:</span>
            {DAY_PRESETS.map((p) => (
              <button key={p.label} type="button" className="font-medium text-ink-soft underline-offset-2 hover:text-ink hover:underline" onClick={() => set('weekdays', p.days)}>
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <Field label="Starts">
          <input className="input" type="time" value={d.startTime} onChange={(e) => set('startTime', e.target.value)} />
        </Field>
        <Field label="Ends">
          <input className="input" type="time" value={d.endTime} onChange={(e) => set('endTime', e.target.value)} />
        </Field>

        {subjects.length > 0 && (
          <div className="col-span-2">
            <span className="label">Subjects taught</span>
            <div className="flex flex-wrap gap-1.5">
              {subjects.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  aria-pressed={d.subjectIds.includes(s.id)}
                  onClick={() => set('subjectIds', toggle(d.subjectIds, s.id) as string[])}
                  className={chip(d.subjectIds.includes(s.id))}
                >
                  {s.name}
                </button>
              ))}
            </div>
          </div>
        )}

        <Field label="Teacher" className="col-span-2 sm:col-span-1">
          <select className="select" value={d.teacherId} onChange={(e) => set('teacherId', e.target.value)}>
            <option value="">Not assigned</option>
            {teachers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </Field>
        <div className="col-span-2 sm:col-span-1">
          <span className="label">Mode</span>
          <div className="flex gap-1.5">
            {MODES.map((m) => (
              <button key={m.value} type="button" aria-pressed={d.mode === m.value} onClick={() => set('mode', m.value)} className={chip(d.mode === m.value)}>
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {d.mode !== 'online' && (
          <Field label="Room">
            <input className="input" value={d.room} onChange={(e) => set('room', e.target.value)} placeholder="Hall A" />
          </Field>
        )}
        {d.mode !== 'offline' && (
          <Field label="Class link" hint={batch?.calendarEventId ? 'Made by Google Calendar' : 'Meet, Zoom or Teams'}>
            <input className="input" value={d.meetLink} onChange={(e) => set('meetLink', e.target.value)} placeholder="https://meet.google.com/…" />
          </Field>
        )}
        <Field label="Seats">
          <input className="input num" inputMode="numeric" value={d.capacity} onChange={(e) => set('capacity', e.target.value.replace(/\D/g, ''))} />
        </Field>
        <Field label={`Monthly fee (${currencyLabel()})`} hint="Optional">
          <input className="input num" inputMode="numeric" value={d.fee} onChange={(e) => set('fee', e.target.value.replace(/\D/g, ''))} placeholder="e.g. 2500" />
        </Field>
        <Field label="Batch starts on" hint="Optional">
          <input className="input" type="date" value={d.startDate} onChange={(e) => set('startDate', e.target.value)} />
        </Field>
        <Field label="Notes" className="col-span-2">
          <input className="input" value={d.notes} onChange={(e) => set('notes', e.target.value)} placeholder="e.g. Girls only, English medium" />
        </Field>
      </form>
    </Modal>
  );
}
