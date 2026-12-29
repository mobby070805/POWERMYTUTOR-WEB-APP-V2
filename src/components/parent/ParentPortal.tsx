'use client';

import { ChevronLeft, ChevronRight, GraduationCap, LogOut, Phone } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { ChartLegend, LineChart } from '@/components/charts/LineChart';
import { CardHeader, Field, ScoreText, Segmented, StatCard } from '@/components/ui/primitives';
import { examRoster, examStats, rankStudents, studentSummary, summariesFor } from '@/lib/analytics';
import {
  academicYearFor,
  addDays,
  firstName,
  formatDate,
  formatRupees,
  formatShortDate,
  formatTime,
  gradeFor,
  parseISO,
  phoneKey,
  relativeDay,
  todayISO,
  whatsappNumber,
} from '@/lib/format';
import { invoiceState, monthLabel } from '@/lib/billing';
import { attendanceByStudent } from '@/lib/insights';
import { useStore } from '@/lib/store';
import { termsFor } from '@/lib/terms';
import type { AppData, Center, Invoice, Student } from '@/lib/types';
import { WhatsAppLogo } from '@/components/ui/WhatsAppLogo';

const SESSION_KEY = 'pmt:parent';

interface ParentSession {
  centerId: string;
  phone: string; // last 10 digits
}

function readSession(): ParentSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as ParentSession) : null;
  } catch {
    return null;
  }
}

function writeSession(s: ParentSession | null) {
  try {
    if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s));
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    /* private mode — the session lasts until the tab closes */
  }
}

/** Every active child at this center registered under the parent's mobile number. */
function childrenOf(data: AppData, s: ParentSession) {
  return data.students.filter((x) => x.centerId === s.centerId && x.status === 'active' && phoneKey(x.parentPhone) === s.phone);
}

export function ParentPortal() {
  const { data } = useStore();
  const [session, setSession] = useState<ParentSession | null>(null);
  const [ready, setReady] = useState(false);
  // On a center's own address (parents.theircenter.com), only that center's families can sign in.
  const [hostCenter, setHostCenter] = useState<Center | undefined>();

  useEffect(() => {
    const host = window.location.hostname.toLowerCase();
    setHostCenter(data.centers.find((c) => c.portalDomain && c.portalDomain === host));
    setSession(readSession());
    setReady(true);
  }, [data.centers]);

  const kids = session ? childrenOf(data, session) : [];
  const center = session ? data.centers.find((c) => c.id === session.centerId) : undefined;

  if (!ready) return null;
  if (!session || !center || kids.length === 0) {
    return (
      <Login
        center={hostCenter}
        onSignIn={(s) => {
          writeSession(s);
          setSession(s);
        }}
      />
    );
  }
  return (
    <Home
      center={center}
      kids={kids}
      onSignOut={() => {
        writeSession(null);
        setSession(null);
      }}
    />
  );
}

function PortalBar({ center, right }: { center?: Center; right?: React.ReactNode }) {
  return (
    <header className="sticky top-0 z-30 border-b border-ink/10 bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-3xl items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-ink font-display text-[13px] font-extrabold text-white">
            {(center?.code || 'P').slice(0, 2)}
          </span>
          <span className="min-w-0">
            <span className="block truncate font-display text-[15px] font-extrabold tracking-tight">{center?.name ?? 'Parent portal'}</span>
            {center && <span className="block text-[11px] font-medium uppercase tracking-[0.14em] text-ink-muted">Parent portal</span>}
          </span>
        </div>
        {right}
      </div>
    </header>
  );
}

/* ───────────── Sign in ───────────── */

function Login({ center, onSignIn }: { center?: Center; onSignIn: (s: ParentSession) => void }) {
  const { data, logContact } = useStore();
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const demo = data.sample ? data.students.find((s) => (!center || s.centerId === center.id) && s.status === 'active' && s.parentPhone) : undefined;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const key = phoneKey(phone);
    const raw = code.trim().toUpperCase().replace(/\s+/g, '');
    const wanted = /^\d+$/.test(raw) ? `STU-${raw}` : raw;
    if (key.length < 10) return setError('Enter the 10-digit mobile number you gave the center.');
    if (!wanted) return setError('Enter your child’s student ID.');
    const match = data.students.find(
      (s) =>
        s.status === 'active' &&
        (!center || s.centerId === center.id) &&
        s.code.toUpperCase() === wanted &&
        phoneKey(s.parentPhone) === key,
    );
    if (!match) return setError('That mobile number and student ID don’t match our records. Please check with the center office.');
    const session = { centerId: match.centerId, phone: key };
    // Each child's portal visit counts towards parent engagement on the staff side.
    for (const kid of childrenOf(data, session)) logContact(kid.id, 'portal', '', match.centerId);
    onSignIn(session);
  }

  return (
    <div className="min-h-screen bg-cream-soft">
      <PortalBar center={center} />
      <main className="mx-auto max-w-md px-4 pb-16 pt-10 sm:pt-16">
        <h1 className="font-display text-[1.9rem] font-extrabold leading-tight tracking-tight">
          Your child’s <span className="text-green">progress</span>, any time
        </h1>
        <p className="mt-2 text-[15px] text-ink-muted">Marks, attendance and upcoming exams — straight from {center?.name ?? 'your tuition center'}.</p>
        <form onSubmit={submit} className="card card-pad mt-6 space-y-4" noValidate>
          <Field label="Parent’s mobile number" hint="The number registered with the center">
            <input
              className="input num"
              inputMode="tel"
              autoComplete="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="98xxx xxxxx"
            />
          </Field>
          <Field label="Student ID" hint="On the report card or fee receipt, e.g. STU-1024">
            <input className="input num uppercase" value={code} onChange={(e) => setCode(e.target.value)} placeholder="STU-1024" autoCapitalize="characters" />
          </Field>
          {error && <p className="text-[13px] text-danger">{error}</p>}
          <button type="submit" className="btn-primary w-full">
            Sign in
          </button>
        </form>
        {demo && (
          <p className="mt-4 rounded-2xl border border-dashed border-ink/15 p-3 text-[13px] text-ink-muted">
            Sample data: try <span className="num font-semibold text-ink">{demo.parentPhone}</span> with{' '}
            <span className="num font-semibold text-ink">{demo.code}</span>.
          </p>
        )}
        <p className="mt-6 text-center text-[12px] text-ink-faint">You’ll only ever see your own child’s records.</p>
      </main>
    </div>
  );
}

/* ───────────── Portal home ───────────── */

function Home({ center, kids, onSignOut }: { center: Center; kids: Student[]; onSignOut: () => void }) {
  const { data, markIndex } = useStore();
  const terms = termsFor(center.levelLabel, center.levelLabelPlural);
  const [kidId, setKidId] = useState(kids[0].id);
  const kid = kids.find((k) => k.id === kidId) ?? kids[0];
  const today = todayISO();
  const year = center.activeYear;

  const view = useMemo(() => {
    const classmates = data.students.filter((s) => s.centerId === center.id && s.classId === kid.classId && s.status === 'active');
    const centerStudents = data.students.filter((s) => s.centerId === center.id);
    const exams = data.exams
      .filter((e) => e.centerId === center.id && e.academicYear === year && e.classId === kid.classId)
      .sort((a, b) => a.date.localeCompare(b.date));
    const summary = studentSummary(kid.id, exams, markIndex);
    const ranking = rankStudents(classmates, summariesFor(classmates, exams, markIndex));
    const rank = ranking.find((r) => r.student.id === kid.id)?.rank;
    const classAvg = new Map(summary.results.map((r) => [r.exam.id, examStats(r.exam, markIndex, centerStudents, center).average]));
    const upcoming = exams.filter((e) => e.date >= today && examRoster(e, [kid]).length > 0 && !markIndex.has(e.id));
    const sessions = data.attendance.filter((a) => a.batchId === kid.batchId && academicYearFor(a.date) === year);
    const att = attendanceByStudent([kid], sessions).get(kid.id)!;
    const batch = data.batches.find((b) => b.id === kid.batchId);
    const teacher = data.teachers.find((t) => t.id === batch?.teacherId);
    const cls = data.classes.find((c) => c.id === kid.classId);
    const invoices = data.invoices
      .filter((i) => i.studentId === kid.id && i.status !== 'void')
      .sort((a, b) => b.issuedOn.localeCompare(a.issuedOn));
    return { summary, rank, ranked: ranking.length, classAvg, upcoming, sessions, att, batch, teacher, cls, invoices };
  }, [data, center, kid, markIndex, year, today]);

  const scored = view.summary.results.filter((r) => r.percent !== null);
  const parentFirst = kid.parentName ? firstName(kid.parentName) : '';

  return (
    <div className="min-h-screen bg-cream-soft">
      <PortalBar
        center={center}
        right={
          <button className="btn-ghost btn-sm" onClick={onSignOut}>
            <LogOut className="h-4 w-4" strokeWidth={1.8} />
            Sign out
          </button>
        }
      />
      <main className="mx-auto max-w-3xl space-y-4 px-4 pb-16 pt-6 sm:px-6 sm:pt-8">
        {kids.length > 1 && <Segmented id="kid" value={kid.id} onChange={setKidId} options={kids.map((k) => ({ value: k.id, label: k.name.split(' ')[0] }))} />}
        <div>
          <p className="text-sm text-ink-muted">{parentFirst ? `Hello ${parentFirst},` : 'Hello,'}</p>
          <h1 className="font-display text-[1.7rem] font-extrabold leading-tight tracking-tight sm:text-[2rem]">
            <span className="text-green">{kid.name.split(' ')[0]}</span>’s progress
          </h1>
          <p className="mt-1 text-[13px] text-ink-muted">
            {kid.name} · {view.cls?.name} · {view.batch?.name} · Roll {kid.rollNumber} · <span className="num">{kid.code}</span>
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatCard
            label="Attendance"
            value={
              view.att.percent === null ? '—' : <span className={view.att.percent < center.attendanceAlertPercent ? 'text-danger' : ''}>{view.att.percent}%</span>
            }
            sub={view.att.held ? `${view.att.present} of ${view.att.held} classes` : 'Not marked yet'}
          />
          <StatCard label="Average score" value={view.summary.average === null ? '—' : `${view.summary.average}%`} delta={view.summary.change} sub={year} />
          <StatCard label={`${terms.Level} rank`} value={view.rank ? `#${view.rank}` : '—'} sub={`of ${view.ranked} in ${view.cls?.name ?? terms.level}`} />
          <StatCard label="Exams taken" value={view.summary.attempted} sub={view.summary.absent ? `${view.summary.absent} missed` : 'None missed'} />
        </div>

        <section className="card card-pad">
          <CardHeader title="Marks" sub={`${kid.name.split(' ')[0]} vs ${terms.level} average`} />
          {scored.length ? (
            <div className="mt-4">
              <LineChart
                labels={scored.map((r) => formatShortDate(r.exam.date))}
                details={scored.map((r) => r.exam.name)}
                series={[
                  { id: 'me', label: kid.name.split(' ')[0], tone: 'focus', values: scored.map((r) => r.percent) },
                  { id: 'class', label: `${terms.Level} average`, tone: 'context', values: scored.map((r) => view.classAvg.get(r.exam.id) ?? null) },
                ]}
                reference={{ value: center.passPercent, label: 'Pass' }}
                height={210}
              />
              <div className="mt-2">
                <ChartLegend
                  items={[
                    { label: kid.name.split(' ')[0], tone: 'focus' },
                    { label: `${terms.Level} average`, tone: 'context' },
                  ]}
                />
              </div>
            </div>
          ) : (
            <p className="mt-3 text-sm text-ink-muted">Results appear here after the first exam is marked.</p>
          )}
          {view.summary.results.length > 0 && (
            <ul className="mt-4 divide-y divide-ink/[0.06] border-t border-ink/[0.06]">
              {[...view.summary.results].reverse().map((r) => (
                <li key={r.exam.id} className="flex items-center gap-3 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-ink">{r.exam.name}</span>
                    <span className="block truncate text-[12px] text-ink-muted">
                      {formatDate(r.exam.date, { year: false })}
                      {view.classAvg.get(r.exam.id) != null && ` · ${terms.level} avg ${view.classAvg.get(r.exam.id)}%`}
                      {r.mark.remarks && ` · “${r.mark.remarks}”`}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    {r.mark.absent ? (
                      <span className="pill-muted">Absent</span>
                    ) : (
                      <>
                        <span className="num block text-sm font-semibold">
                          {r.mark.marks}/{r.exam.maxMarks}
                        </span>
                        <span className="block text-[12px]">
                          <ScoreText value={r.percent} pass={center.passPercent} className="text-[12px]" />
                          <span className="ml-1 font-semibold text-ink-muted">{r.percent === null ? '' : gradeFor(r.percent, center.gradingScale)}</span>
                        </span>
                      </>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {view.invoices.length > 0 && <FeesCard invoices={view.invoices} center={center} today={today} />}

        <AttendanceCalendar sessions={view.sessions} kid={kid} weekdays={view.batch?.weekdays ?? []} today={today} />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <section className="card card-pad">
            <CardHeader title="Coming up" sub="Scheduled exams" />
            <ul className="mt-3 space-y-3">
              {view.upcoming.length === 0 && <li className="text-sm text-ink-muted">No exams scheduled right now.</li>}
              {view.upcoming.slice(0, 4).map((e) => (
                <li key={e.id} className="flex gap-3">
                  <span className="flex w-11 shrink-0 flex-col items-center rounded-xl border border-ink/10 py-1">
                    <span className="num font-display text-base font-bold leading-none">{e.date.slice(8)}</span>
                    <span className="mt-0.5 text-[10px] uppercase tracking-wide text-ink-muted">{formatShortDate(e.date).split(' ')[1]}</span>
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-ink">{e.name}</span>
                    <span className="block text-[12px] text-ink-muted">
                      {relativeDay(e.date, today)} · {e.maxMarks} marks{e.syllabus ? ` · ${e.syllabus}` : ''}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
          <section className="card card-pad">
            <CardHeader title="Batch details" />
            <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[13px]">
              <dt className="text-ink-muted">Batch</dt>
              <dd className="text-right text-ink">{view.batch?.name ?? '—'}</dd>
              <dt className="text-ink-muted">Days</dt>
              <dd className="text-right text-ink">{view.batch?.days ?? '—'}</dd>
              <dt className="text-ink-muted">Time</dt>
              <dd className="text-right text-ink">{view.batch ? `${formatTime(view.batch.startTime)} – ${formatTime(view.batch.endTime)}` : '—'}</dd>
              <dt className="text-ink-muted">Teacher</dt>
              <dd className="truncate text-right text-ink">{view.teacher?.name ?? '—'}</dd>
              {view.batch?.room && (
                <>
                  <dt className="text-ink-muted">{view.batch.mode === 'online' ? 'Where' : 'Room'}</dt>
                  <dd className="truncate text-right text-ink">{view.batch.room}</dd>
                </>
              )}
            </dl>
          </section>
        </div>

        {center.phone && (
          <section className="flex flex-col gap-3 rounded-2xl border border-brand/15 bg-brand/[0.06] p-5 text-ink sm:flex-row sm:items-center sm:justify-between sm:rounded-3xl">
            <div>
              <h2 className="font-display text-lg font-bold tracking-tight">Questions about {kid.name.split(' ')[0]}?</h2>
              <p className="text-[13px] text-ink-muted">{[center.address, center.city].filter(Boolean).join(', ') || center.name}</p>
            </div>
            <div className="flex gap-2">
              <a href={`tel:${center.phone.replace(/\s/g, '')}`} className="btn-primary btn-sm">
                <Phone className="h-4 w-4" strokeWidth={1.8} />
                Call center
              </a>
              <a
                href={`https://wa.me/${whatsappNumber(center.phone)}?text=${encodeURIComponent(`Hello, I'm ${kid.parentName || 'a parent'} (${kid.name}, ${kid.code}).`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-ghost btn-sm"
              >
                <WhatsAppLogo className="h-[18px] w-[18px]" />
                WhatsApp
              </a>
            </div>
          </section>
        )}
        <p className="text-center text-[12px] text-ink-faint">
          <GraduationCap className="mr-1 inline h-3.5 w-3.5" strokeWidth={1.8} />
          Powered by Power My Tutor
        </p>
      </main>
    </div>
  );
}

function FeesCard({ invoices, center, today }: { invoices: Invoice[]; center: Center; today: string }) {
  const open = invoices.filter((i) => i.status === 'due');
  const owed = open.reduce((a, i) => a + i.total, 0);
  return (
    <section className="card card-pad">
      <CardHeader
        title="Fees"
        sub={owed ? `${formatRupees(owed)} to pay` : 'All paid — thank you!'}
        action={owed ? <span className="pill-danger">{open.length} unpaid</span> : <span className="pill-green">Paid up</span>}
      />
      {owed > 0 && center.billing.upiId && (
        <p className="mt-3 rounded-xl bg-cream-soft p-3 text-[13px] text-ink-soft">
          Pay by UPI to <span className="num font-semibold text-ink">{center.billing.upiId}</span> from any UPI app, adding the invoice number as the
          note.
        </p>
      )}
      <ul className="mt-3 divide-y divide-ink/[0.06]">
        {invoices.slice(0, 4).map((i) => {
          const st = invoiceState(i, today);
          return (
            <li key={i.id} className="flex items-center gap-3 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-ink">{monthLabel(i.month)}</span>
                <span className="num block text-[12px] text-ink-muted">
                  {i.number} · {st === 'paid' ? `paid ${formatDate(i.paidOn ?? i.issuedOn, { year: false })}` : `due ${formatDate(i.dueOn, { year: false })}`}
                </span>
              </span>
              <span className="num text-sm font-semibold">{formatRupees(i.total)}</span>
              <span className={st === 'paid' ? 'pill-green' : st === 'overdue' ? 'pill-danger' : 'pill-outline'}>
                {st === 'paid' ? 'Paid' : st === 'overdue' ? 'Overdue' : 'Due'}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function AttendanceCalendar({
  sessions,
  kid,
  weekdays,
  today,
}: {
  sessions: AppData['attendance'];
  kid: Student;
  weekdays: number[];
  today: string;
}) {
  const [month, setMonth] = useState(today.slice(0, 7));
  const byDate = new Map(sessions.map((s) => [s.date, s]));
  const first = parseISO(`${month}-01`);
  const daysInMonth = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  // Monday-first grid.
  const lead = (first.getDay() + 6) % 7;
  const cells = Array.from({ length: lead + daysInMonth }, (_, i) => (i < lead ? null : `${month}-${String(i - lead + 1).padStart(2, '0')}`));
  const inMonth = sessions.filter((s) => s.date.startsWith(month) && s.date >= kid.joinedOn);
  const absentDays = inMonth.filter((s) => s.absentIds.includes(kid.id)).length;
  const label = first.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  const shift = (n: number) => setMonth(addDays(`${month}-15`, n * 30).slice(0, 7));

  return (
    <section className="card card-pad">
      <CardHeader
        title="Attendance"
        sub={inMonth.length ? `${inMonth.length - absentDays} of ${inMonth.length} classes attended in ${label.split(' ')[0]}` : `No classes marked in ${label.split(' ')[0]}`}
        action={
          <div className="flex items-center gap-1">
            <button className="icon-btn h-8 w-8" onClick={() => shift(-1)} aria-label="Previous month">
              <ChevronLeft className="h-4 w-4" strokeWidth={1.8} />
            </button>
            <span className="w-28 text-center text-[13px] font-semibold">{label}</span>
            <button className="icon-btn h-8 w-8" onClick={() => shift(1)} disabled={month >= today.slice(0, 7)} aria-label="Next month">
              <ChevronRight className="h-4 w-4" strokeWidth={1.8} />
            </button>
          </div>
        }
      />
      <div className="mt-4 grid grid-cols-7 gap-1 text-center">
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
          <span key={i} className="pb-1 text-[11px] font-semibold text-ink-muted">
            {d}
          </span>
        ))}
        {cells.map((date, i) => {
          if (!date) return <span key={i} />;
          const s = byDate.get(date);
          const marked = s && date >= kid.joinedOn;
          const absent = marked && s.absentIds.includes(kid.id);
          const classDay = weekdays.includes(parseISO(date).getDay());
          return (
            <span
              key={date}
              title={marked ? (absent ? 'Absent' : 'Present') : classDay && date < today ? 'Not marked' : undefined}
              className={`num flex aspect-square items-center justify-center rounded-full text-[12px] sm:text-[13px] ${
                absent
                  ? 'bg-danger font-semibold text-white'
                  : marked
                    ? 'bg-green-tint font-semibold text-green'
                    : date === today
                      ? 'ring-1 ring-ink/30'
                      : 'text-ink-faint'
              }`}
            >
              {Number(date.slice(8))}
            </span>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink-muted">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-green-tint ring-1 ring-green/40" /> Present
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-danger" /> Absent
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full ring-1 ring-ink/15" /> No class or not marked
        </span>
      </div>
    </section>
  );
}
