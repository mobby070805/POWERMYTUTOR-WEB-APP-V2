'use client';

import { Check, ChevronLeft, ChevronRight, LogOut, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Avatar, Field } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';
import { addDays, compareRoll, firstName, formatDate, formatTime, photoUrl, relativeDay, todayISO, weekdayOf } from '@/lib/format';
import { useStore } from '@/lib/store';
import { findTeacherByLogin } from '@/lib/teacherApp';
import { termsFor } from '@/lib/terms';
import type { Batch, Center, Teacher } from '@/lib/types';
import { AppLogo } from '@/components/ui/AppLogo';

const SESSION_KEY = 'pmt:teacher';

function readSession(): string | null {
  try {
    return localStorage.getItem(SESSION_KEY);
  } catch {
    return null;
  }
}

function writeSession(id: string | null) {
  try {
    if (id) localStorage.setItem(SESSION_KEY, id);
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    /* private mode — the session lasts until the tab closes */
  }
}

/** Phone-first app for teachers: today's batches and one-tap attendance. Nothing about fees, other teachers or settings. */
export function TeacherApp() {
  const { data, touchTeacher } = useStore();
  const [id, setId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setId(readSession());
    setReady(true);
  }, []);

  const teacher = id ? data.teachers.find((t) => t.id === id && t.access?.enabled) : undefined;
  const center = teacher ? data.centers.find((c) => c.id === teacher.centerId) : undefined;

  if (!ready) return null;
  if (!teacher || !center)
    return (
      <SignIn
        onSignIn={(t) => {
          writeSession(t.id);
          setId(t.id);
          touchTeacher(t.id);
        }}
      />
    );
  return (
    <Home
      teacher={teacher}
      center={center}
      onSignOut={() => {
        writeSession(null);
        setId(null);
      }}
    />
  );
}

function Bar({ title, sub, right }: { title: string; sub?: string; right?: React.ReactNode }) {
  return (
    <header className="sticky top-0 z-30 border-b border-ink/10 bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-xl items-center justify-between gap-3 px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <AppLogo size={32} />
          <span className="min-w-0">
            <span className="block truncate font-display text-[15px] font-extrabold tracking-tight">{title}</span>
            {sub && <span className="block truncate text-[11px] font-medium uppercase tracking-[0.14em] text-ink-muted">{sub}</span>}
          </span>
        </div>
        {right}
      </div>
    </header>
  );
}

function SignIn({ onSignIn }: { onSignIn: (t: Teacher) => void }) {
  const { data } = useStore();
  const [login, setLogin] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const demo = data.sample ? data.teachers.find((t) => t.access?.enabled) : undefined;

  return (
    <div className="min-h-screen bg-cream-soft">
      <Bar title="Power My Tutor" sub="Teacher app" />
      <main className="mx-auto max-w-md px-4 pb-16 pt-10">
        <h1 className="font-display text-[1.9rem] font-extrabold leading-tight tracking-tight">
          Attendance in <span className="text-green">30 seconds</span>
        </h1>
        <p className="mt-2 text-[15px] text-ink-muted">Sign in with the details your center sent you.</p>
        <form
          className="card card-pad mt-6 space-y-4"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            const t = findTeacherByLogin(data, login, code);
            if (!t) return setError('That email/mobile and code don’t match. Ask your center for a new code.');
            onSignIn(t);
          }}
        >
          <Field label="Email or mobile number">
            <input className="input" value={login} onChange={(e) => setLogin(e.target.value)} autoComplete="username" placeholder="name@gmail.com" />
          </Field>
          <Field label="One-time code" hint="6 digits, from your center’s message">
            <input
              className="input num tracking-[0.3em]"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              placeholder="••••••"
            />
          </Field>
          {error && <p className="text-[13px] text-danger">{error}</p>}
          <button type="submit" className="btn-primary w-full">
            Sign in
          </button>
        </form>
        {demo?.access && (
          <p className="mt-4 rounded-2xl border border-dashed border-ink/15 p-3 text-[13px] text-ink-muted">
            Sample data: try <span className="font-semibold text-ink">{demo.access.login}</span> with code{' '}
            <span className="num font-semibold text-ink">{demo.access.code}</span>.
          </p>
        )}
      </main>
    </div>
  );
}

function Home({ teacher, center, onSignOut }: { teacher: Teacher; center: Center; onSignOut: () => void }) {
  const { data, saveAttendance } = useStore();
  const toast = useToast();
  const terms = termsFor(center.levelLabel, center.levelLabelPlural);
  const today = todayISO();
  const [date, setDate] = useState(today);
  const [open, setOpen] = useState<string | null>(null);

  const mine = useMemo(
    () => data.batches.filter((b) => b.teacherId === teacher.id).sort((a, b) => a.startTime.localeCompare(b.startTime)),
    [data.batches, teacher.id],
  );
  const scheduled = mine.filter((b) => b.weekdays.includes(weekdayOf(date)));
  const others = mine.filter((b) => !b.weekdays.includes(weekdayOf(date)));
  const session = (b: Batch) => data.attendance.find((a) => a.batchId === b.id && a.date === date);
  const className = (b: Batch) => data.classes.find((c) => c.id === b.classId)?.name ?? terms.Level;
  const batch = mine.find((b) => b.id === open);

  return (
    <div className="min-h-screen bg-cream-soft">
      <Bar
        title={center.name}
        sub="Teacher app"
        right={
          <button className="icon-btn" onClick={onSignOut} aria-label="Sign out">
            <LogOut className="h-[18px] w-[18px]" strokeWidth={1.8} />
          </button>
        }
      />
      <main className="mx-auto max-w-xl px-4 pb-28 pt-5">
        {batch ? (
          <Roster
            batch={batch}
            className={className(batch)}
            date={date}
            onBack={() => setOpen(null)}
            onSave={(absent) => {
              saveAttendance(batch.id, date, absent);
              toast(`${batch.name}: attendance saved`);
              setOpen(null);
            }}
          />
        ) : (
          <>
            <p className="text-sm text-ink-muted">Hello {firstName(teacher.name)},</p>
            <h1 className="font-display text-[1.6rem] font-extrabold leading-tight tracking-tight">
              {date === today ? 'Today’s' : `${relativeDay(date, today)}’s`} <span className="text-green">classes</span>
            </h1>
            <div className="mt-3 flex items-center gap-1">
              <button className="icon-btn" onClick={() => setDate(addDays(date, -1))} aria-label="Previous day">
                <ChevronLeft className="h-5 w-5" strokeWidth={1.8} />
              </button>
              <span className="min-w-[150px] text-center text-sm font-semibold">{formatDate(date, { weekday: true, year: false })}</span>
              <button className="icon-btn" onClick={() => setDate(addDays(date, 1))} disabled={date >= today} aria-label="Next day">
                <ChevronRight className="h-5 w-5" strokeWidth={1.8} />
              </button>
            </div>

            {mine.length === 0 && (
              <p className="card card-pad mt-4 text-sm text-ink-muted">No batches are assigned to you yet. Ask your center to add you as a batch’s teacher.</p>
            )}
            <ul className="mt-4 space-y-3">
              {scheduled.map((b) => (
                <BatchRow key={b.id} b={b} className={className(b)} done={session(b)?.absentIds} onOpen={() => setOpen(b.id)} />
              ))}
            </ul>
            {mine.length > 0 && scheduled.length === 0 && <p className="mt-4 text-sm text-ink-muted">None of your batches meet on this day.</p>}
            {others.length > 0 && (
              <>
                <p className="mb-2 mt-6 text-[12px] font-semibold uppercase tracking-[0.12em] text-ink-muted">Extra class? Other batches</p>
                <ul className="space-y-2">
                  {others.map((b) => (
                    <BatchRow key={b.id} b={b} className={className(b)} done={session(b)?.absentIds} onOpen={() => setOpen(b.id)} quiet />
                  ))}
                </ul>
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}

function BatchRow({ b, className, done, onOpen, quiet }: { b: Batch; className: string; done?: string[]; onOpen: () => void; quiet?: boolean }) {
  return (
    <li>
      <button onClick={onOpen} className={`card-link flex w-full items-center gap-3 text-left ${quiet ? 'p-3' : 'p-4'}`}>
        <span className="min-w-0 flex-1">
          <span className="block font-display text-[15px] font-bold tracking-tight">
            {className} · {b.name}
          </span>
          <span className="block text-[13px] text-ink-muted">
            {formatTime(b.startTime)} – {formatTime(b.endTime)}
            {b.room ? ` · ${b.room}` : ''}
          </span>
        </span>
        {done ? (
          <span className="pill-green">
            <Check className="h-3 w-3" strokeWidth={2.4} />
            {done.length ? `${done.length} absent` : 'All present'}
          </span>
        ) : (
          <span className="btn-primary btn-sm">Mark</span>
        )}
      </button>
    </li>
  );
}

function Roster({ batch, className, date, onBack, onSave }: { batch: Batch; className: string; date: string; onBack: () => void; onSave: (absentIds: string[]) => void }) {
  const { data } = useStore();
  const roster = data.students
    .filter((s) => s.batchId === batch.id && s.status === 'active' && (!s.joinedOn || s.joinedOn <= date))
    .sort((a, b) => compareRoll(a.rollNumber, b.rollNumber));
  const saved = data.attendance.find((a) => a.batchId === batch.id && a.date === date);
  const [absent, setAbsent] = useState<Set<string>>(() => new Set(saved?.absentIds ?? []));

  return (
    <div>
      <button className="mb-3 inline-flex items-center gap-1 text-[13px] font-medium text-ink-muted" onClick={onBack}>
        <ChevronLeft className="h-4 w-4" strokeWidth={1.8} />
        All classes
      </button>
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-[1.4rem] font-extrabold leading-tight tracking-tight">
            {className} · {batch.name}
          </h1>
          <p className="text-[13px] text-ink-muted">{formatDate(date, { weekday: true, year: false })} · tap anyone who’s absent</p>
        </div>
        <span className="num shrink-0 text-right">
          <span className="font-display text-2xl font-bold">{roster.length - absent.size}</span>
          <span className="text-sm text-ink-muted">/{roster.length}</span>
        </span>
      </div>
      <ul className="card mt-4 divide-y divide-ink/[0.06] overflow-hidden">
        {roster.length === 0 && <li className="p-5 text-sm text-ink-muted">No students in this batch yet.</li>}
        {roster.map((s) => {
          const off = absent.has(s.id);
          return (
            <li key={s.id}>
              <button
                aria-pressed={off}
                onClick={() =>
                  setAbsent((p) => {
                    const n = new Set(p);
                    if (n.has(s.id)) n.delete(s.id);
                    else n.add(s.id);
                    return n;
                  })
                }
                className={`flex min-h-[56px] w-full items-center gap-3 px-4 py-2.5 text-left ${off ? 'bg-danger-tint/60' : 'active:bg-cream-soft'}`}
              >
                <Avatar name={s.name} size="sm" photo={photoUrl(s)} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-medium text-ink">{s.name}</span>
                  {s.rollNumber && <span className="num block truncate text-[12px] text-ink-muted">Roll {s.rollNumber}</span>}
                </span>
                <span
                  className={`inline-flex w-[88px] shrink-0 items-center justify-center gap-1 rounded-full py-1.5 text-[12px] font-semibold ${
                    off ? 'bg-danger text-white' : 'border border-ink/10 text-ink-soft'
                  }`}
                >
                  {off ? <X className="h-3.5 w-3.5" strokeWidth={2.4} /> : <Check className="h-3.5 w-3.5 text-green" strokeWidth={2.4} />}
                  {off ? 'Absent' : 'Present'}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-ink/10 bg-white/95 px-4 pb-[calc(env(safe-area-inset-bottom)+12px)] pt-3 backdrop-blur">
        <div className="mx-auto flex max-w-xl gap-2">
          {absent.size > 0 && (
            <button className="btn-ghost" onClick={() => setAbsent(new Set())}>
              All present
            </button>
          )}
          <button className="btn-primary flex-1" onClick={() => onSave(roster.filter((s) => absent.has(s.id)).map((s) => s.id))} disabled={!roster.length}>
            {saved ? 'Update attendance' : 'Save attendance'}
          </button>
        </div>
      </div>
    </div>
  );
}
