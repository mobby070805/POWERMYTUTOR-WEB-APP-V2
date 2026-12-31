'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, ArrowLeft, ArrowRight, Check, Loader2, Plus, Search, Trash2, UserPlus, Video, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { GoogleLogo } from '@/components/ui/GoogleLogo';
import { Field } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';
import { academicYearFor, addDays, compareRoll, formatDate, formatTime, plural, todayISO, WEEK_ORDER, WEEKDAY_SHORT, weekdayOf } from '@/lib/format';
import { currencyLabel } from '@/lib/region';
import { connectGoogleUrl, createClassEvent, localTimeZone, useGoogleStatus } from '@/lib/google/client';
import { useStore } from '@/lib/store';
import { useAcademyMode } from '@/lib/appApi';
import { useTerms } from '@/lib/terms';
import type { BatchMode } from '@/lib/types';

const RESUME_KEY = 'pmt:batch-wizard';

type MeetChoice = 'google' | 'paste' | 'later';

interface Draft {
  classId: string;
  name: string;
  subjectIds: string[];
  fee: string;
  notes: string;
  teacherId: string;
  capacity: string;
  mode: BatchMode;
  room: string;
  meetChoice: MeetChoice;
  meetLink: string;
  weekdays: number[];
  startTime: string;
  endTime: string;
  startDate: string;
  endDate: string;
  calendar: boolean;
  inviteTeacher: boolean;
  inviteParents: boolean;
}

interface NewRow {
  name: string;
  parentName: string;
  parentPhone: string;
}

interface Saved {
  d: Draft;
  step: number;
  picked: string[];
  rows: NewRow[];
}

const STEPS = ['Details', 'Teacher & mode', 'Students', 'Schedule'];

const MODES: { value: BatchMode; label: string; hint: string }[] = [
  { value: 'offline', label: 'In person', hint: 'Classes at your center' },
  { value: 'online', label: 'Online', hint: 'Video classes, e.g. Google Meet' },
  { value: 'hybrid', label: 'Hybrid', hint: 'In the room and online together' },
];

const DAY_PRESETS: { label: string; days: number[] }[] = [
  { label: 'Mon – Fri', days: [1, 2, 3, 4, 5] },
  { label: 'Mon – Sat', days: [1, 2, 3, 4, 5, 6] },
  { label: 'Mon, Wed, Fri', days: [1, 3, 5] },
  { label: 'Tue, Thu, Sat', days: [2, 4, 6] },
  { label: 'Weekends', days: [6, 0] },
];

const chip = (on: boolean) =>
  `pill border px-3 py-1.5 text-[13px] ${on ? 'border-brand bg-brand text-white' : 'border-ink/15 bg-white text-ink-soft hover:border-ink/30'}`;

/** Session dates from start to end (or the next `limit`) on the chosen weekdays. */
function sessions(weekdays: number[], start: string, end: string, limit = 400) {
  const out: string[] = [];
  if (!weekdays.length || !start) return out;
  let d = start;
  for (let i = 0; i < 1200 && out.length < limit; i++) {
    if (end && d > end) break;
    if (weekdays.includes(weekdayOf(d))) out.push(d);
    d = addDays(d, 1);
  }
  return out;
}

function sessionEnd(today: string) {
  const start = Number(academicYearFor(today).slice(0, 4));
  return `${start + 1}-05-31`;
}

export function BatchWizard({ open, onClose, classId, resume }: { open: boolean; onClose: () => void; classId?: string; resume?: boolean }) {
  const toast = useToast();
  const t = useTerms();
  const { classes, batches, teachers, subjects, students, classNames, batchById, saveBatch, saveTeacher, moveStudents, addStudents } = useStore();
  const { status: google } = useGoogleStatus();
  const today = todayISO();
  // Karate, football…: batches keep running (no school year), so no last day by default.
  const academyMode = useAcademyMode();
  const marks = !academyMode || academyMode.marks;

  const blank = (): Draft => ({
    classId: classId || classes[0]?.id || '',
    name: '',
    subjectIds: subjects.length === 1 ? [subjects[0].id] : [],
    fee: '',
    notes: '',
    teacherId: '',
    capacity: '30',
    mode: 'offline',
    room: '',
    meetChoice: 'google',
    meetLink: '',
    weekdays: [1, 2, 3, 4, 5],
    startTime: '17:00',
    endTime: '18:00',
    startDate: today,
    endDate: marks ? sessionEnd(today) : '',
    calendar: true,
    inviteTeacher: true,
    inviteParents: false,
  });

  const [step, setStep] = useState(0);
  const [d, setD] = useState<Draft>(blank);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [rows, setRows] = useState<NewRow[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // Set once the batch exists, so a failed Google step can be retried without making a second batch.
  const [createdId, setCreatedId] = useState('');
  const [calendarError, setCalendarError] = useState('');
  const [q, setQ] = useState('');
  const [addingTeacher, setAddingTeacher] = useState(false);
  const [teacherDraft, setTeacherDraft] = useState({ name: '', email: '', phone: '' });

  useEffect(() => {
    if (!open) return;
    setError('');
    setCalendarError('');
    setCreatedId('');
    setQ('');
    setAddingTeacher(false);
    let restored: Saved | null = null;
    if (resume) {
      try {
        restored = JSON.parse(sessionStorage.getItem(RESUME_KEY) ?? 'null');
      } catch {
        restored = null;
      }
      sessionStorage.removeItem(RESUME_KEY);
    }
    if (restored) {
      setD({ ...blank(), ...restored.d });
      setStep(restored.step);
      setPicked(new Set(restored.picked));
      setRows(restored.rows);
    } else {
      setD(blank());
      setStep(0);
      setPicked(new Set());
      setRows([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, classId, resume]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose();
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, busy, onClose]);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((p) => ({ ...p, [k]: v }));
  const online = d.mode !== 'offline';
  const teacher = teachers.find((x) => x.id === d.teacherId);
  const capacity = Math.max(1, Number(d.capacity) || 30);
  const newRows = rows.filter((r) => r.name.trim());
  const headcount = picked.size + newRows.length;

  // Students who could join: same level first, then everyone else active, minus those already picked elsewhere.
  const candidates = useMemo(() => {
    const term = q.trim().toLowerCase();
    return students
      .filter((s) => s.status === 'active')
      .filter(
        (s) =>
          !term ||
          s.name.toLowerCase().includes(term) ||
          s.code.toLowerCase().includes(term) ||
          // Matching the current batch lets owners pull a whole batch across in one go.
          `${classNames.get(s.classId) ?? ''} ${batchById.get(s.batchId)?.name ?? ''}`.toLowerCase().includes(term),
      )
      .sort(
        (a, b) =>
          Number(b.classId === d.classId) - Number(a.classId === d.classId) ||
          (batchById.get(a.batchId)?.name ?? '').localeCompare(batchById.get(b.batchId)?.name ?? '') ||
          compareRoll(a.rollNumber, b.rollNumber),
      );
  }, [students, q, d.classId, batchById, classNames]);

  const sameLevel = candidates.filter((s) => s.classId === d.classId);
  const otherLevel = candidates.filter((s) => s.classId !== d.classId);
  const allSessions = useMemo(() => sessions(d.weekdays, d.startDate, d.endDate), [d.weekdays, d.startDate, d.endDate]);

  const parentEmails = useMemo(() => {
    const emails = new Set<string>();
    for (const id of picked) {
      const s = students.find((x) => x.id === id);
      if (s?.parentEmail) emails.add(s.parentEmail);
    }
    return [...emails];
  }, [picked, students]);

  const wantsGoogle = online ? d.meetChoice === 'google' : d.calendar;

  function validate(s: number): string {
    if (s === 0) {
      if (!d.classId) return `Add a ${t.level} first.`;
      if (!d.name.trim()) return 'Give the batch a name, e.g. Evening or Batch B.';
      if (batches.some((b) => b.classId === d.classId && b.name.trim().toLowerCase() === d.name.trim().toLowerCase()))
        return `${classNames.get(d.classId)} already has a batch called “${d.name.trim()}”.`;
    }
    if (s === 1) {
      if (online && d.meetChoice === 'paste' && d.meetLink.trim() && !/^https?:\/\/\S+$/i.test(d.meetLink.trim()))
        return 'The meeting link should start with https://';
    }
    if (s === 2) {
      const bad = rows.find((r) => r.name.trim() && r.parentPhone && r.parentPhone.replace(/\D/g, '').length < 10);
      if (bad) return `Check ${bad.name.trim()}’s parent phone — it needs 10 digits.`;
    }
    if (s === 3) {
      if (!d.weekdays.length) return 'Pick at least one day.';
      if (d.endTime <= d.startTime) return 'End time must be after start time.';
      if (!d.startDate) return 'Pick the first day of classes.';
      if (d.endDate && d.endDate < d.startDate) return 'The last day can’t be before the first day.';
    }
    return '';
  }

  function next() {
    const e = validate(step);
    setError(e);
    if (!e) setStep((s) => Math.min(STEPS.length - 1, s + 1));
  }

  function goTo(i: number) {
    if (i <= step) return setStep(i);
    for (let s = step; s < i; s++) {
      const e = validate(s);
      if (e) {
        setStep(s);
        return setError(e);
      }
    }
    setError('');
    setStep(i);
  }

  /** Saves the batch and its students. Returns the batch id. */
  function createBatch() {
    const batch = saveBatch({
      name: d.name,
      classId: d.classId,
      subjectIds: d.subjectIds,
      fee: Number(d.fee) || 0,
      notes: d.notes,
      teacherId: d.teacherId,
      capacity,
      mode: d.mode,
      room: d.mode === 'online' ? '' : d.room,
      meetLink: online && d.meetChoice === 'paste' ? d.meetLink.trim() : '',
      weekdays: d.weekdays,
      startTime: d.startTime,
      endTime: d.endTime,
      startDate: d.startDate,
      endDate: d.endDate,
    });
    if (picked.size) moveStudents([...picked], batch.id);
    if (newRows.length)
      addStudents(
        newRows.map((r) => ({
          name: r.name,
          parentName: r.parentName,
          parentPhone: r.parentPhone,
          parentEmail: '',
          classId: d.classId,
          batchId: batch.id,
          joinedOn: d.startDate && d.startDate > today ? d.startDate : today,
        })),
      );
    setCreatedId(batch.id);
    return batch.id;
  }

  async function addToCalendar(batchId: string) {
    const attendees = [
      ...(d.inviteTeacher && teacher?.email ? [teacher.email] : []),
      ...(d.inviteParents ? parentEmails : []),
    ];
    const out = await createClassEvent({
      summary: `${classNames.get(d.classId) ?? ''} · ${d.name.trim()}`.trim(),
      description: [
        `Batch: ${classNames.get(d.classId) ?? ''} · ${d.name.trim()}`,
        teacher ? `Teacher: ${teacher.name}` : '',
        d.mode === 'hybrid' && d.room ? `Room: ${d.room}` : d.mode === 'offline' && d.room ? `Room: ${d.room}` : '',
        'Scheduled with Power My Tutor',
      ]
        .filter(Boolean)
        .join('\n'),
      weekdays: d.weekdays,
      startTime: d.startTime,
      endTime: d.endTime,
      startDate: d.startDate,
      endDate: d.endDate,
      timeZone: localTimeZone(),
      meet: online,
      attendees,
    });
    saveBatch({
      id: batchId,
      name: d.name,
      classId: d.classId,
      meetLink: out.meetLink || undefined,
      calendarEventId: out.eventId,
      calendarLink: out.calendarLink,
    });
    return out;
  }

  async function finish(later = false) {
    const upTo = later ? Math.min(step, 0) : 3;
    for (let s = 0; s <= upTo; s++) {
      const e = validate(s);
      if (e) {
        setStep(s);
        return setError(e);
      }
    }
    setError('');
    setBusy(true);
    const id = createdId || createBatch();
    let calNote = '';
    if (!later && wantsGoogle && google?.connected) {
      try {
        const out = await addToCalendar(id);
        calNote = out.meetLink ? ' · Meet link created' : ' · added to Google Calendar';
      } catch (e) {
        setBusy(false);
        setCalendarError(e instanceof Error ? e.message : 'Google Calendar didn’t respond.');
        return;
      }
    }
    setBusy(false);
    toast(
      later
        ? `${d.name.trim()} saved — finish its details any time from the batch card`
        : `${d.name.trim()} created${headcount ? ` with ${plural(headcount, 'student')}` : ''}${calNote}`,
    );
    onClose();
    setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 250);
  }

  function connectGoogle() {
    const saved: Saved = { d, step, picked: [...picked], rows };
    sessionStorage.setItem(RESUME_KEY, JSON.stringify(saved));
    window.location.href = connectGoogleUrl('/batches?wizard=resume');
  }

  /** Ticks (or, if all are already ticked, unticks) every student in a list — respects the search. */
  const toggleAll = (ids: string[]) =>
    setPicked((p) => {
      const n = new Set(p);
      const all = ids.every((id) => n.has(id));
      ids.forEach((id) => (all ? n.delete(id) : n.add(id)));
      return n;
    });

  const togglePick = (id: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="no-print fixed inset-0 z-[70] flex flex-col bg-cream-soft"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 16 }}
          transition={{ duration: 0.2 }}
          role="dialog"
          aria-modal="true"
          aria-label="Create batch"
        >
          {/* Header + stepper */}
          <header className="shrink-0 border-b border-ink/10 bg-white">
            <div className="mx-auto flex h-14 max-w-3xl items-center justify-between px-4 sm:px-6">
              <div className="min-w-0">
                <h2 className="truncate font-display text-[17px] font-extrabold tracking-tight">
                  {d.name.trim() ? `New batch · ${d.name.trim()}` : 'Create batch'}
                </h2>
              </div>
              <button className="icon-btn -mr-2" onClick={onClose} disabled={busy} aria-label="Close">
                <X className="h-5 w-5" strokeWidth={1.8} />
              </button>
            </div>
            <ol className="mx-auto flex max-w-3xl items-center gap-2 px-4 pb-3 sm:px-6">
              {STEPS.map((label, i) => {
                const done = i < step;
                const on = i === step;
                return (
                  <li key={label} className="flex min-w-0 flex-1 items-center gap-2">
                    <button onClick={() => goTo(i)} disabled={busy} className="flex min-w-0 items-center gap-2" aria-current={on ? 'step' : undefined}>
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold transition-colors ${
                          on || done ? 'bg-brand text-white' : 'border border-ink/20 bg-white text-ink-muted'
                        }`}
                      >
                        {done ? <Check className="h-3.5 w-3.5" strokeWidth={2.6} /> : i + 1}
                      </span>
                      <span className={`hidden truncate text-[13px] font-medium sm:inline ${on ? 'text-ink' : 'text-ink-muted'}`}>{label}</span>
                    </button>
                    {i < STEPS.length - 1 && <span className={`h-px flex-1 ${i < step ? 'bg-brand' : 'bg-ink/15'}`} />}
                  </li>
                );
              })}
            </ol>
          </header>

          {/* Body */}
          <div className="flex-1 overflow-y-auto">
            <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6 sm:py-8">
              <p className="eyebrow-text">
                Step {step + 1} of {STEPS.length}
              </p>
              <h3 className="mt-1 font-display text-xl font-extrabold tracking-tight sm:text-2xl">
                {['What is this batch?', 'Who teaches, and where?', 'Who’s in it?', 'When does it meet?'][step]}
              </h3>

              <div className="mt-5 space-y-5">
                {step === 0 && (
                  <>
                    {classes.length === 0 ? (
                      <div className="rounded-2xl border border-ink/10 bg-white p-4 text-sm">
                        A batch belongs to a {t.level} (e.g. {t.Level} 8).{' '}
                        <Link href="/batches" onClick={onClose} className="font-semibold underline">
                          Add a {t.level} first
                        </Link>
                        .
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <Field label={t.Level}>
                          <select className="select" value={d.classId} onChange={(e) => set('classId', e.target.value)}>
                            {classes.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        </Field>
                        <Field label="Batch name" hint="Usually the time or purpose">
                          <input
                            autoFocus
                            className="input"
                            value={d.name}
                            onChange={(e) => set('name', e.target.value)}
                            placeholder="e.g. Evening, Weekend, JEE Crash"
                          />
                        </Field>
                      </div>
                    )}
                    <div>
                      <span className="label">Subjects taught</span>
                      {subjects.length ? (
                        <div className="flex flex-wrap gap-1.5">
                          {subjects.map((s) => {
                            const on = d.subjectIds.includes(s.id);
                            return (
                              <button
                                key={s.id}
                                type="button"
                                aria-pressed={on}
                                className={chip(on)}
                                onClick={() => set('subjectIds', on ? d.subjectIds.filter((x) => x !== s.id) : [...d.subjectIds, s.id])}
                              >
                                {on && <Check className="h-3 w-3" strokeWidth={2.6} />}
                                {s.name}
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="rounded-xl border border-dashed border-ink/15 p-3 text-[13px] text-ink-muted">
                          No subjects yet — that’s fine.{' '}
                          <Link href="/subjects" onClick={onClose} className="font-semibold text-ink underline">
                            Add subjects
                          </Link>{' '}
                          any time.
                        </p>
                      )}
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <Field label={`Monthly fee (${currencyLabel()})`} hint="Optional — used for monthly invoices">
                        <input
                          className="input num"
                          inputMode="numeric"
                          value={d.fee}
                          onChange={(e) => set('fee', e.target.value.replace(/\D/g, ''))}
                          placeholder="e.g. 2500"
                        />
                      </Field>
                      <Field label="Notes" hint="Optional">
                        <input className="input" value={d.notes} onChange={(e) => set('notes', e.target.value)} placeholder="e.g. Olympiad track, English medium" />
                      </Field>
                    </div>
                  </>
                )}

                {step === 1 && (
                  <>
                    <div>
                      <span className="label">Teacher</span>
                      {!addingTeacher ? (
                        <div className="flex gap-2">
                          <select className="select" value={d.teacherId} onChange={(e) => set('teacherId', e.target.value)}>
                            <option value="">Assign later</option>
                            {teachers.map((x) => (
                              <option key={x.id} value={x.id}>
                                {x.name}
                                {x.email ? '' : ' (no email)'}
                              </option>
                            ))}
                          </select>
                          <button type="button" className="btn-ghost btn-sm shrink-0" onClick={() => setAddingTeacher(true)}>
                            <UserPlus className="h-4 w-4" strokeWidth={1.8} />
                            New
                          </button>
                        </div>
                      ) : (
                        <div className="rounded-2xl border border-ink/10 bg-white p-3.5">
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                            <input
                              autoFocus
                              className="input"
                              placeholder="Name"
                              value={teacherDraft.name}
                              onChange={(e) => setTeacherDraft({ ...teacherDraft, name: e.target.value })}
                            />
                            <input
                              className="input"
                              type="email"
                              placeholder="Email (for calendar invites)"
                              value={teacherDraft.email}
                              onChange={(e) => setTeacherDraft({ ...teacherDraft, email: e.target.value })}
                            />
                            <input
                              className="input"
                              inputMode="tel"
                              placeholder="Phone"
                              value={teacherDraft.phone}
                              onChange={(e) => setTeacherDraft({ ...teacherDraft, phone: e.target.value })}
                            />
                          </div>
                          <div className="mt-2.5 flex justify-end gap-2">
                            <button type="button" className="btn-ghost btn-sm" onClick={() => setAddingTeacher(false)}>
                              Cancel
                            </button>
                            <button
                              type="button"
                              className="btn-ink btn-sm"
                              disabled={!teacherDraft.name.trim()}
                              onClick={() => {
                                const created = saveTeacher({ ...teacherDraft, subjectIds: d.subjectIds });
                                set('teacherId', created.id);
                                setTeacherDraft({ name: '', email: '', phone: '' });
                                setAddingTeacher(false);
                                toast(`${created.name} added as a teacher`);
                              }}
                            >
                              Add teacher
                            </button>
                          </div>
                        </div>
                      )}
                      {teacher && !teacher.email && (
                        <p className="mt-1.5 text-[12px] text-ink-muted">Add {teacher.name}’s email on the Teachers page so they get calendar invites.</p>
                      )}
                    </div>

                    <div>
                      <span className="label">How are classes held?</span>
                      <div className="grid grid-cols-3 gap-2">
                        {MODES.map((m) => {
                          const on = d.mode === m.value;
                          return (
                            <button
                              key={m.value}
                              type="button"
                              aria-pressed={on}
                              onClick={() => set('mode', m.value)}
                              className={`rounded-2xl border p-3 text-left transition ${on ? 'border-brand bg-brand text-white' : 'border-ink/10 bg-white hover:border-ink/30'}`}
                            >
                              <span className="block text-sm font-semibold">{m.label}</span>
                              <span className={`mt-0.5 hidden text-[12px] sm:block ${on ? 'text-white/70' : 'text-ink-muted'}`}>{m.hint}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      {d.mode !== 'online' && (
                        <Field label="Room" hint="Optional">
                          <input className="input" value={d.room} onChange={(e) => set('room', e.target.value)} placeholder="e.g. Hall A" />
                        </Field>
                      )}
                      <Field label="Seats" hint={`Leave as is if there’s no limit · ${headcount ? `${headcount} picked so far` : 'used for the seats bar'}`}>
                        <input className="input num" inputMode="numeric" value={d.capacity} onChange={(e) => set('capacity', e.target.value.replace(/\D/g, ''))} />
                      </Field>
                    </div>

                    {online && (
                      <div className="rounded-2xl border border-ink/10 bg-white p-4">
                        <div className="flex items-center gap-2 text-sm font-semibold">
                          <Video className="h-4 w-4" strokeWidth={1.8} />
                          Class link
                        </div>
                        <div className="mt-3 space-y-2">
                          {(
                            [
                              ['google', 'Create a Google Meet link automatically', 'One link for every class, added to the calendar invite.'],
                              ['paste', 'Use my own link', 'Zoom, Teams, or an existing Meet room.'],
                              ['later', 'Add a link later', ''],
                            ] as [MeetChoice, string, string][]
                          ).map(([v, label, hint]) => (
                            <label key={v} className="flex cursor-pointer items-start gap-3 rounded-xl p-2 hover:bg-cream-soft/60">
                              <input type="radio" name="meet" className="mt-1 accent-brand" checked={d.meetChoice === v} onChange={() => set('meetChoice', v)} />
                              <span className="min-w-0 text-[13px]">
                                <span className="flex items-center gap-1.5 font-medium text-ink">
                                  {v === 'google' && <GoogleLogo className="h-3.5 w-3.5" />}
                                  {label}
                                </span>
                                {hint && <span className="block text-ink-muted">{hint}</span>}
                              </span>
                            </label>
                          ))}
                        </div>
                        {d.meetChoice === 'paste' && (
                          <input
                            className="input mt-2"
                            value={d.meetLink}
                            onChange={(e) => set('meetLink', e.target.value)}
                            placeholder="https://meet.google.com/abc-defg-hij or a Zoom link"
                          />
                        )}
                        {d.meetChoice === 'google' && google && !google.connected && (
                          <GoogleNotice configured={google.configured} onConnect={connectGoogle} />
                        )}
                      </div>
                    )}
                  </>
                )}

                {step === 2 && (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[13px] text-ink-muted">
                        Move students in from other batches, or add new ones. You can also do this later from the Students page.
                      </p>
                      <span className={`num pill ${headcount > capacity ? 'bg-danger-tint text-danger' : 'bg-white text-ink-soft ring-1 ring-ink/10'}`}>
                        {headcount}/{capacity} seats
                      </span>
                    </div>

                    <section className="overflow-hidden rounded-2xl border border-ink/10 bg-white">
                      <div className="flex items-center gap-2 border-b border-ink/[0.07] p-3">
                        <div className="relative flex-1">
                          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" strokeWidth={1.8} />
                          <input className="input h-9 rounded-full py-1 pl-9 text-[13px]" placeholder="Find a student, class or batch" value={q} onChange={(e) => setQ(e.target.value)} />
                        </div>
                        {candidates.length > 0 && (
                          <button
                            className="btn-ghost btn-sm shrink-0"
                            onClick={() => toggleAll(candidates.map((s) => s.id))}
                            aria-pressed={candidates.every((s) => picked.has(s.id))}
                          >
                            {candidates.every((s) => picked.has(s.id)) ? (
                              'Unselect all'
                            ) : (
                              <>
                                <Check className="h-3.5 w-3.5" strokeWidth={2.4} />
                                {q.trim() ? `Select all ${candidates.length} found` : `Select all ${candidates.length}`}
                              </>
                            )}
                          </button>
                        )}
                        {picked.size > 0 && !candidates.every((s) => picked.has(s.id)) && (
                          <button className="shrink-0 text-[12px] font-medium text-ink-muted hover:text-ink" onClick={() => setPicked(new Set())}>
                            Clear {picked.size}
                          </button>
                        )}
                      </div>
                      <div className="max-h-[340px] overflow-y-auto">
                        {candidates.length === 0 && <p className="p-6 text-center text-[13px] text-ink-muted">No students found.</p>}
                        {[
                          [`In ${classNames.get(d.classId) ?? `this ${t.level}`}`, sameLevel],
                          [`Other ${t.levels}`, otherLevel],
                        ].map(([title, list]) =>
                          (list as typeof candidates).length ? (
                            <div key={title as string}>
                              <div className="sticky top-0 z-[1] flex items-center justify-between gap-2 bg-cream-soft px-4 py-1.5">
                                <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">
                                  {title as string} · {(list as typeof candidates).length}
                                </span>
                                <button
                                  className="text-[12px] font-semibold text-ink hover:underline"
                                  onClick={() => toggleAll((list as typeof candidates).map((s) => s.id))}
                                >
                                  {(list as typeof candidates).every((s) => picked.has(s.id)) ? 'Unselect all' : 'Select all'}
                                </button>
                              </div>
                              <ul>
                                {(list as typeof candidates).map((s) => {
                                  const on = picked.has(s.id);
                                  return (
                                    <li key={s.id}>
                                      <label className={`flex cursor-pointer items-center gap-3 px-4 py-2 ${on ? 'bg-ink/[0.04]' : 'hover:bg-cream-soft/60'}`}>
                                        <input type="checkbox" className="h-4 w-4 accent-brand" checked={on} onChange={() => togglePick(s.id)} />
                                        <span className="min-w-0 flex-1">
                                          <span className="block truncate text-sm font-medium">{s.name}</span>
                                          <span className="block truncate text-[12px] text-ink-muted">
                                            now in {classNames.get(s.classId)} · {batchById.get(s.batchId)?.name ?? 'no batch'}
                                          </span>
                                        </span>
                                        <span className="num text-[12px] text-ink-faint">{s.code}</span>
                                      </label>
                                    </li>
                                  );
                                })}
                              </ul>
                            </div>
                          ) : null,
                        )}
                      </div>
                    </section>

                    <section className="rounded-2xl border border-ink/10 bg-white p-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold">New students</span>
                        <button className="btn-ghost btn-sm" onClick={() => setRows((r) => [...r, { name: '', parentName: '', parentPhone: '' }])}>
                          <Plus className="h-4 w-4" strokeWidth={2} />
                          Add a student
                        </button>
                      </div>
                      {rows.length === 0 ? (
                        <p className="mt-2 text-[13px] text-ink-muted">Joining fresh? Add them here — they get a student ID and roll number automatically.</p>
                      ) : (
                        <ul className="mt-3 space-y-2">
                          {rows.map((r, i) => (
                            <li key={i} className="grid grid-cols-[1fr_auto] gap-2 sm:grid-cols-[1.2fr_1fr_1fr_auto]">
                              <input
                                autoFocus={i === rows.length - 1 && !r.name}
                                className="input"
                                placeholder="Student name"
                                value={r.name}
                                onChange={(e) => setRows((list) => list.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
                              />
                              <button className="icon-btn sm:order-last" onClick={() => setRows((list) => list.filter((_, j) => j !== i))} aria-label="Remove row">
                                <Trash2 className="h-4 w-4" strokeWidth={1.8} />
                              </button>
                              <input
                                className="input"
                                placeholder="Parent name"
                                value={r.parentName}
                                onChange={(e) => setRows((list) => list.map((x, j) => (j === i ? { ...x, parentName: e.target.value } : x)))}
                              />
                              <input
                                className="input"
                                inputMode="tel"
                                placeholder="Parent phone"
                                value={r.parentPhone}
                                onChange={(e) => setRows((list) => list.map((x, j) => (j === i ? { ...x, parentPhone: e.target.value } : x)))}
                              />
                            </li>
                          ))}
                        </ul>
                      )}
                    </section>
                  </>
                )}

                {step === 3 && (
                  <>
                    <div>
                      <span className="label">Days</span>
                      <div className="flex flex-wrap gap-1.5">
                        {WEEK_ORDER.map((w) => {
                          const on = d.weekdays.includes(w);
                          return (
                            <button
                              key={w}
                              type="button"
                              aria-pressed={on}
                              onClick={() => set('weekdays', on ? d.weekdays.filter((x) => x !== w) : [...d.weekdays, w])}
                              className={`h-10 w-12 rounded-full border text-[13px] font-medium ${on ? 'border-brand bg-brand text-white' : 'border-ink/15 bg-white text-ink-soft hover:border-ink/30'}`}
                            >
                              {WEEKDAY_SHORT[w]}
                            </button>
                          );
                        })}
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-ink-muted">
                        <span>Quick pick:</span>
                        {DAY_PRESETS.map((p) => (
                          <button key={p.label} type="button" className="font-medium text-ink-soft hover:text-ink hover:underline" onClick={() => set('weekdays', p.days)}>
                            {p.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <Field label="Starts at">
                        <input className="input" type="time" value={d.startTime} onChange={(e) => set('startTime', e.target.value)} />
                      </Field>
                      <Field label="Ends at">
                        <input className="input" type="time" value={d.endTime} onChange={(e) => set('endTime', e.target.value)} />
                      </Field>
                      <Field label="First day">
                        <input className="input" type="date" value={d.startDate} onChange={(e) => set('startDate', e.target.value)} />
                      </Field>
                      <Field label="Last day" hint="Optional — leave empty to keep running">
                        <input className="input" type="date" value={d.endDate} min={d.startDate} onChange={(e) => set('endDate', e.target.value)} />
                      </Field>
                    </div>

                    {/* What the schedule produces, so owners can sanity-check it before saving. */}
                    {d.weekdays.length > 0 && d.endTime > d.startTime && (
                      <section className="rounded-2xl border border-ink/10 bg-white p-4">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <span className="text-sm font-semibold">First classes</span>
                          <span className="num text-[12px] text-ink-muted">
                            {d.endDate ? `${plural(allSessions.length, 'class', 'classes')} until ${formatDate(d.endDate)}` : 'Repeats every week'} ·{' '}
                            {localTimeZone()}
                          </span>
                        </div>
                        <ul className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                          {allSessions.slice(0, 6).map((s) => (
                            <li key={s} className="flex items-center justify-between rounded-xl bg-cream-soft px-3 py-2 text-[13px]">
                              <span className="font-medium">{formatDate(s, { weekday: true, year: false })}</span>
                              <span className="num text-ink-muted">
                                {formatTime(d.startTime)} – {formatTime(d.endTime)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </section>
                    )}

                    <section className="rounded-2xl border border-ink/10 bg-white p-4">
                      <div className="flex items-center gap-2 text-sm font-semibold">
                        <GoogleLogo className="h-4 w-4" />
                        Google Calendar{online ? ' & Meet' : ''}
                      </div>
                      {online ? (
                        <p className="mt-1 text-[13px] text-ink-muted">
                          {d.meetChoice === 'google'
                            ? 'A recurring event with one Meet link for every class.'
                            : d.meetChoice === 'paste'
                              ? 'You chose your own link, so no calendar event is created.'
                              : 'Add a link later from the batch card.'}{' '}
                          <button className="font-medium text-ink underline" onClick={() => setStep(1)}>
                            Change
                          </button>
                        </p>
                      ) : (
                        <label className="mt-2 flex items-start gap-3">
                          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-brand" checked={d.calendar} onChange={(e) => set('calendar', e.target.checked)} />
                          <span className="text-[13px]">
                            <span className="font-medium text-ink">Add these classes to Google Calendar</span>
                            <span className="block text-ink-muted">A recurring event with the room and timing — no meeting link.</span>
                          </span>
                        </label>
                      )}
                      {wantsGoogle && (
                        <>
                          {google && !google.connected ? (
                            <GoogleNotice configured={google.configured} onConnect={connectGoogle} />
                          ) : (
                            <div className="mt-3 space-y-2 border-t border-ink/[0.07] pt-3">
                              <label className="flex items-start gap-3 text-[13px]">
                                <input
                                  type="checkbox"
                                  className="mt-0.5 h-4 w-4 accent-brand"
                                  checked={d.inviteTeacher}
                                  disabled={!teacher?.email}
                                  onChange={(e) => set('inviteTeacher', e.target.checked)}
                                />
                                <span>
                                  Invite the teacher{teacher ? ` (${teacher.email || 'no email on file'})` : ' — none assigned yet'}
                                </span>
                              </label>
                              <label className="flex items-start gap-3 text-[13px]">
                                <input
                                  type="checkbox"
                                  className="mt-0.5 h-4 w-4 accent-brand"
                                  checked={d.inviteParents}
                                  disabled={!parentEmails.length}
                                  onChange={(e) => set('inviteParents', e.target.checked)}
                                />
                                <span>
                                  Invite parents ({parentEmails.length ? `${plural(parentEmails.length, 'email')} on file` : 'no parent emails among the students picked'})
                                </span>
                              </label>
                              {google?.email && <p className="text-[12px] text-ink-muted">Created in {google.email}’s calendar.</p>}
                            </div>
                          )}
                        </>
                      )}
                    </section>

                    {calendarError && (
                      <div className="flex flex-col gap-3 rounded-2xl border border-danger/30 bg-danger-tint/40 p-4 text-[13px] sm:flex-row sm:items-center sm:justify-between">
                        <span className="flex items-start gap-2 text-ink">
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-danger" strokeWidth={1.8} />
                          <span>
                            <span className="font-semibold">The batch is saved, but Google Calendar failed:</span> {calendarError}
                          </span>
                        </span>
                        <span className="flex shrink-0 gap-2">
                          <button
                            className="btn-ghost btn-sm"
                            onClick={() => {
                              setCalendarError('');
                              toast(`${d.name.trim()} created without a calendar event`, 'info');
                              onClose();
                            }}
                          >
                            Skip
                          </button>
                          <button
                            className="btn-primary btn-sm"
                            onClick={() => {
                              setCalendarError('');
                              finish();
                            }}
                          >
                            Try again
                          </button>
                        </span>
                      </div>
                    )}
                  </>
                )}

                {error && <p className="text-[13px] font-medium text-danger">{error}</p>}
              </div>
            </div>
          </div>

          {/* Footer */}
          <footer className="shrink-0 border-t border-ink/10 bg-white pb-[env(safe-area-inset-bottom)]">
            <div className="mx-auto flex max-w-3xl items-center gap-2 px-4 py-3 sm:px-6">
              {step > 0 ? (
                <button className="btn-ghost btn-sm" onClick={() => (setError(''), setStep((s) => s - 1))} disabled={busy}>
                  <ArrowLeft className="h-4 w-4" strokeWidth={1.8} />
                  Back
                </button>
              ) : (
                <button className="btn-ghost btn-sm" onClick={onClose} disabled={busy}>
                  Cancel
                </button>
              )}
              {!createdId && (
                <button
                  className="px-2 text-[13px] font-medium text-ink-muted hover:text-ink hover:underline disabled:opacity-40"
                  onClick={() => finish(true)}
                  disabled={busy || !d.name.trim() || !d.classId}
                  title="Save the batch now and fill in the rest later"
                >
                  Do it later
                </button>
              )}
              <div className="ml-auto">
                {step < STEPS.length - 1 ? (
                  <button className="btn-primary" onClick={next} disabled={busy}>
                    Next: {STEPS[step + 1]}
                    <ArrowRight className="h-4 w-4" strokeWidth={2} />
                  </button>
                ) : (
                  <button className="btn-primary" onClick={() => finish()} disabled={busy}>
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" strokeWidth={2.4} />}
                    {busy ? 'Creating…' : wantsGoogle && google?.connected ? 'Create batch & calendar' : 'Create batch'}
                  </button>
                )}
              </div>
            </div>
          </footer>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function GoogleNotice({ configured, onConnect }: { configured: boolean; onConnect: () => void }) {
  return (
    <div className="mt-3 flex flex-col gap-2 rounded-xl bg-cream-soft p-3 text-[13px] sm:flex-row sm:items-center sm:justify-between">
      <span className="text-ink-soft">
        {configured
          ? 'Google Calendar isn’t connected in this browser yet. Your progress here is kept while you connect.'
          : 'Google Calendar isn’t set up on the server yet, so the batch will be created without a calendar event.'}
      </span>
      {configured && (
        <button type="button" className="btn-ghost btn-sm shrink-0" onClick={onConnect}>
          <GoogleLogo className="h-4 w-4" />
          Connect Google
        </button>
      )}
    </div>
  );
}
