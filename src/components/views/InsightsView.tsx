'use client';

import { Lightbulb, NotebookPen } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { BarList } from '@/components/charts/ColumnChart';
import { ContactForm } from '@/components/forms/ContactForm';
import { Avatar, CardHeader, Delta, EmptyState, PageHeader, ScoreText, Segmented, StatCard } from '@/components/ui/primitives';
import { rankStudents } from '@/lib/analytics';
import { formatDate, photoUrl, plural, relativeDay, todayISO, whatsappNumber } from '@/lib/format';
import {
  CHANNEL_LABEL,
  daysSince,
  engagement,
  teacherStats,
  weakReasons,
  type AttendanceStat,
  type WeakReason,
} from '@/lib/insights';
import { useStore } from '@/lib/store';
import { useTerms } from '@/lib/terms';
import type { Student } from '@/lib/types';
import { WhatsAppLogo } from '@/components/ui/WhatsAppLogo';
import { localDay } from '@/lib/region';

type Tab = 'top' | 'weak' | 'teachers' | 'parents';
const TABS: { value: Tab; label: string }[] = [
  { value: 'top', label: 'Top students' },
  { value: 'weak', label: 'Weak students' },
  { value: 'teachers', label: 'Teachers' },
  { value: 'parents', label: 'Parents' },
];

export function InsightsView() {
  const router = useRouter();
  const params = useSearchParams();
  const tab = (TABS.find((t) => t.value === params.get('tab'))?.value ?? 'top') as Tab;
  const { students, center } = useStore();
  const [contactFor, setContactFor] = useState<Student | null>(null);

  if (students.length === 0) {
    return (
      <div>
        <PageHeader title="Insights" />
        <div className="card">
          <EmptyState icon={Lightbulb} title="Nothing to analyse yet" description="Add students, take attendance and enter marks — insights fill in by themselves." />
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader title="Insights" description={`Who’s leading, who needs help, how batches and parents are doing · ${center.activeYear}`} />
      <div className="mb-4">
        <Segmented id="insights-tab" value={tab} onChange={(v) => router.replace(`/insights?tab=${v}`, { scroll: false })} options={TABS} />
      </div>
      {tab === 'top' && <TopStudents />}
      {tab === 'weak' && <WeakStudents onLog={setContactFor} />}
      {tab === 'teachers' && <Teachers />}
      {tab === 'parents' && <Parents onLog={setContactFor} />}
      <ContactForm student={contactFor} onClose={() => setContactFor(null)} />
    </div>
  );
}

function ClassFilter({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { classes } = useStore();
  const terms = useTerms();
  return (
    <select className="select w-44 rounded-full py-2 text-[13px]" value={value} onChange={(e) => onChange(e.target.value)} aria-label={terms.Level}>
      <option value="">All {terms.levels}</option>
      {classes.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </select>
  );
}

function AttendanceText({ a, alert }: { a: AttendanceStat | undefined; alert: number }) {
  if (!a || a.percent === null) return <span className="text-ink-faint">—</span>;
  return <span className={`num font-semibold ${a.percent < alert ? 'text-danger' : 'text-ink'}`}>{a.percent}%</span>;
}

/* ───────────── Top students ───────────── */

function TopStudents() {
  const router = useRouter();
  const { classes, students, summaries, attendanceStats, batchById, classNames, center } = useStore();
  const terms = useTerms();
  const [classId, setClassId] = useState('');
  const [all, setAll] = useState(false);
  const active = students.filter((s) => s.status === 'active' && (!classId || s.classId === classId));
  const ranked = rankStudents(active, summaries);
  const perClass = classes
    .filter((c) => !classId || c.id === classId)
    .map((c) => ({ c, top: rankStudents(students.filter((s) => s.status === 'active' && s.classId === c.id), summaries).slice(0, 3) }))
    .filter((x) => x.top.length);
  const rows = all ? ranked : ranked.slice(0, 15);

  return (
    <>
      <div className="mb-4 flex justify-end">
        <ClassFilter value={classId} onChange={setClassId} />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4">
        {perClass.map(({ c, top }) => (
          <section key={c.id} className="card card-pad">
            <CardHeader title={c.name} sub="Top 3 by year average" />
            <ul className="mt-3 space-y-1">
              {top.map(({ student: s, summary, rank }) => (
                <li key={s.id}>
                  <Link href={`/students/${s.id}`} className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-cream-soft">
                    <span className="step-dot">{rank}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-ink">{s.name}</span>
                      <span className="block truncate text-[12px] text-ink-muted">{batchById.get(s.batchId)?.name}</span>
                    </span>
                    <span className="num text-sm font-semibold">{summary.average}%</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      <section className="card mt-4 overflow-hidden">
        <div className="card-pad pb-0 sm:pb-0">
          <CardHeader title={classId ? `${classNames.get(classId)} leaderboard` : 'Center leaderboard'} sub="Year average across every exam taken, with attendance alongside" />
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="table-base">
            <thead>
              <tr>
                <th className="w-14">Rank</th>
                <th>Student</th>
                <th className="hidden sm:table-cell">{terms.Level} · batch</th>
                <th className="text-right">Average</th>
                <th className="hidden text-right md:table-cell">Highest</th>
                <th className="hidden text-right sm:table-cell">Attendance</th>
                <th className="text-right">Trend</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ student: s, summary, rank }) => (
                <tr key={s.id} className="table-row-link" onClick={() => router.push(`/students/${s.id}`)}>
                  <td>{rank <= 3 ? <span className="step-dot">{rank}</span> : <span className="num pl-2 text-ink-muted">{rank}</span>}</td>
                  <td>
                    <span className="block font-medium text-ink">{s.name}</span>
                    <span className="num block text-[12px] text-ink-muted">{s.code}</span>
                  </td>
                  <td className="hidden text-ink-soft sm:table-cell">
                    {classNames.get(s.classId)} · {batchById.get(s.batchId)?.name}
                  </td>
                  <td className="text-right">
                    <ScoreText value={summary.average} pass={center.passPercent} />
                  </td>
                  <td className="num hidden text-right text-ink-soft md:table-cell">{summary.highest}%</td>
                  <td className="hidden text-right sm:table-cell">
                    <AttendanceText a={attendanceStats.get(s.id)} alert={center.attendanceAlertPercent} />
                  </td>
                  <td className="text-right">{summary.change !== null ? <Delta value={summary.change} /> : <span className="text-ink-faint">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {ranked.length > 15 && (
          <div className="border-t border-ink/[0.06] px-5 py-3 text-center">
            <button className="text-[13px] font-semibold text-ink hover:underline" onClick={() => setAll((v) => !v)}>
              {all ? 'Show top 15' : `Show all ${ranked.length}`}
            </button>
          </div>
        )}
      </section>
    </>
  );
}

/* ───────────── Weak students ───────────── */

const REASONS: { value: WeakReason['kind'] | ''; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'low-average', label: 'Low marks' },
  { value: 'dropping', label: 'Dropping' },
  { value: 'low-attendance', label: 'Low attendance' },
  { value: 'missed-exams', label: 'Missed exams' },
];

function progressMessage(s: Student, avg: number | null, att: number | null, centerName: string, centerPhone: string) {
  const facts = [avg !== null ? `average ${avg}%` : '', att !== null ? `attendance ${att}%` : ''].filter(Boolean).join(', ');
  return (
    `Hello ${s.parentName || 'Parent'}, this is ${centerName}. We'd like a quick word about ${s.name.split(' ')[0]}'s progress` +
    `${facts ? ` (${facts})` : ''} and how we can help together.` +
    `${centerPhone ? ` Please call us at ${centerPhone} when convenient.` : ''}`
  );
}

function WeakStudents({ onLog }: { onLog: (s: Student) => void }) {
  const { students, summaries, attendanceStats, contacts, batchById, classNames, center, logContact } = useStore();
  const today = todayISO();
  const [classId, setClassId] = useState('');
  const [reason, setReason] = useState<WeakReason['kind'] | ''>('');
  const eng = useMemo(() => engagement(contacts, today), [contacts, today]);

  const flagged = students
    .filter((s) => s.status === 'active' && (!classId || s.classId === classId))
    .map((s) => ({ s, sum: summaries.get(s.id), att: attendanceStats.get(s.id), reasons: weakReasons(summaries.get(s.id), attendanceStats.get(s.id), center) }))
    .filter((r) => r.reasons.length);
  const count = (k: WeakReason['kind']) => flagged.filter((r) => r.reasons.some((x) => x.kind === k)).length;
  const shown = flagged
    .filter((r) => !reason || r.reasons.some((x) => x.kind === reason))
    // Most reasons first, then lowest average.
    .sort((a, b) => b.reasons.length - a.reasons.length || (a.sum?.average ?? 101) - (b.sum?.average ?? 101));

  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard label="Low marks" value={count('low-average')} sub={`Average below ${center.attentionPercent}%`} />
        <StatCard label="Dropping" value={count('dropping')} sub="Last 3 exams 8+ pts down" />
        <StatCard label="Low attendance" value={count('low-attendance')} sub={`Below ${center.attendanceAlertPercent}%`} />
        <StatCard label="Missed exams" value={count('missed-exams')} sub="Absent for 2 or more" />
      </div>

      <div className="my-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <Segmented id="weak-reason" size="sm" value={reason} onChange={setReason} options={REASONS} />
        <ClassFilter value={classId} onChange={setClassId} />
      </div>

      <section className="card overflow-hidden">
        {shown.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-ink-muted">Nobody flagged for this filter.</p>
        ) : (
          <ul className="divide-y divide-ink/[0.06]">
            {shown.map(({ s, sum, att, reasons }) => {
              const last = eng.lastContact.get(s.id);
              const ago = daysSince(last?.at, today);
              return (
                <li key={s.id} className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:px-5">
                  <Link href={`/students/${s.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                    <Avatar name={s.name} size="sm" photo={photoUrl(s)} />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-ink hover:underline">{s.name}</span>
                      <span className="block truncate text-[12px] text-ink-muted">
                        {classNames.get(s.classId)} · {batchById.get(s.batchId)?.name}
                      </span>
                      <span className="mt-1 flex flex-wrap gap-1">
                        {reasons.map((r) => (
                          <span key={r.kind} className="pill-danger">
                            {r.label}
                          </span>
                        ))}
                      </span>
                    </span>
                  </Link>
                  <div className="flex items-center gap-4 pl-11 sm:pl-0">
                    <span className="text-[12px] text-ink-muted sm:w-32 sm:text-right">
                      Parent contacted
                      <span className={`block font-semibold ${ago === null || ago > 30 ? 'text-danger' : 'text-ink'}`}>
                        {ago === null ? 'Never' : ago === 0 ? 'Today' : `${ago} days ago`}
                      </span>
                    </span>
                    <div className="ml-auto flex gap-1.5 sm:ml-0">
                      {s.parentPhone && (
                        <a
                          className="btn-ghost btn-sm"
                          href={`https://wa.me/${whatsappNumber(s.parentPhone)}?text=${encodeURIComponent(
                            progressMessage(s, sum?.average ?? null, att?.percent ?? null, center.name, center.phone),
                          )}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => logContact(s.id, 'whatsapp', 'Progress concern')}
                          aria-label={`WhatsApp ${s.parentName || 'parent'}`}
                        >
                          <WhatsAppLogo className="h-[18px] w-[18px]" />
                          <span className="hidden md:inline">WhatsApp</span>
                        </a>
                      )}
                      <button className="btn-ghost btn-sm" onClick={() => onLog(s)} aria-label="Log a call or meeting">
                        <NotebookPen className="h-4 w-4" strokeWidth={1.8} />
                        <span className="hidden md:inline">Log</span>
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <p className="mt-3 text-[12px] text-ink-faint">
        Thresholds come from Settings → Grading. Attendance needs at least 5 marked classes before it can flag a student.
      </p>
    </>
  );
}

/* ───────────── Teachers ───────────── */

function Teachers() {
  const { teachers, batches, students, exams, statusOf, summaries, attendanceStats, classNames, center } = useStore();
  const rows = useMemo(
    () => teacherStats(teachers, batches, students, exams, statusOf, summaries, attendanceStats, center),
    [teachers, batches, students, exams, statusOf, summaries, attendanceStats, center],
  );

  if (!teachers.length) {
    return (
      <div className="card">
        <EmptyState icon={Lightbulb} title="No teachers yet" action={<Link href="/teachers" className="btn-primary btn-sm">Add teachers</Link>} />
      </div>
    );
  }

  return (
    <>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="card card-pad">
          <CardHeader title="Average score" sub="Every result of the students in each teacher’s batches" />
          <div className="mt-5">
            <BarList rows={rows.map((r) => ({ label: r.teacher.name, sub: plural(r.students.length, 'student'), value: r.average }))} marker={{ value: center.passPercent, label: 'Pass mark' }} />
          </div>
        </section>
        <section className="card card-pad">
          <CardHeader title="Attendance" sub="Across each teacher’s batches this year" />
          <div className="mt-5">
            <BarList
              rows={rows.map((r) => ({ label: r.teacher.name, sub: plural(r.batches.length, 'batch', 'batches'), value: r.attendance.percent }))}
              marker={{ value: center.attendanceAlertPercent, label: 'Alert level' }}
            />
          </div>
        </section>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-3">
        {rows.map((r) => (
          <section key={r.teacher.id} className="card card-pad">
            <div className="flex items-start gap-3">
              <Avatar name={r.teacher.name} dark />
              <div className="min-w-0">
                <h3 className="truncate font-display text-[15px] font-bold tracking-tight">{r.teacher.name}</h3>
                <p className="truncate text-[12px] text-ink-muted">
                  {r.batches.length ? r.batches.map((b) => `${classNames.get(b.classId)} ${b.name}`).join(', ') : 'No batches assigned'}
                </p>
              </div>
            </div>
            <dl className="mt-4 grid grid-cols-3 gap-x-2 gap-y-3 text-center">
              <Metric label="Average">
                <ScoreText value={r.average} pass={center.passPercent} />
              </Metric>
              <Metric label="Pass rate">
                <span className="num font-semibold">{r.passRate === null ? '—' : `${r.passRate}%`}</span>
              </Metric>
              <Metric label="Attendance">
                <AttendanceText a={r.attendance} alert={center.attendanceAlertPercent} />
              </Metric>
              <Metric label="Improvement">
                {r.improvement === null ? <span className="text-ink-faint">—</span> : <Delta value={r.improvement} />}
              </Metric>
              <Metric label="Weak students">
                <span className={`num font-semibold ${r.weak ? 'text-danger' : ''}`}>{r.weak}</span>
              </Metric>
              <Metric label="Marks pending">
                <span className="num font-semibold">{r.marksPending}</span>
              </Metric>
            </dl>
          </section>
        ))}
      </div>
      <p className="mt-3 text-[12px] text-ink-faint">
        Scores reflect the students a teacher has, not only their teaching — compare teachers of the same class for a fair read. Improvement is the
        average “last 3 exams vs the 3 before” of their students.
      </p>
    </>
  );
}

function Metric({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl bg-cream-soft/70 px-1 py-2">
      <dd className="text-sm">{children}</dd>
      <dt className="mt-0.5 text-[11px] text-ink-muted">{label}</dt>
    </div>
  );
}

/* ───────────── Parents ───────────── */

function Parents({ onLog }: { onLog: (s: Student) => void }) {
  const { students, batches, contacts, summaries, attendanceStats, studentById, classNames, center, logContact } = useStore();
  const today = todayISO();
  const eng = useMemo(() => engagement(contacts, today), [contacts, today]);
  const active = students.filter((s) => s.status === 'active');
  const reached = (s: Student) => {
    const d = daysSince(eng.lastContact.get(s.id)?.at, today);
    return d !== null && d <= 30;
  };
  const notReached = active.filter((s) => !reached(s));
  // Parents of students who need help, not heard from in a month, come first.
  const followUp = notReached
    .map((s) => ({ s, reasons: weakReasons(summaries.get(s.id), attendanceStats.get(s.id), center) }))
    .sort((a, b) => b.reasons.length - a.reasons.length || a.s.name.localeCompare(b.s.name));
  const byBatch = batches
    .map((b) => {
      const bs = active.filter((s) => s.batchId === b.id);
      return {
        label: `${classNames.get(b.classId) ?? ''} ${b.name}`.trim(),
        sub: `${bs.filter(reached).length}/${bs.length}`,
        value: bs.length ? (bs.filter(reached).length / bs.length) * 100 : null,
      };
    })
    .filter((r) => r.value !== null);
  const pctOf = (n: number) => (active.length ? Math.round((n / active.length) * 100) : 0);

  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard label="Parents reached" value={`${pctOf(eng.reached30)}%`} sub={`${eng.reached30} of ${active.length} in 30 days`} />
        <StatCard label="Opened the portal" value={eng.portal30} sub={`${pctOf(eng.portal30)}% of parents, 30 days`} />
        <StatCard label="Messages & calls" value={eng.byChannel30.whatsapp + eng.byChannel30.call + eng.byChannel30.email + eng.byChannel30.meeting} sub={`${eng.byChannel30.whatsapp} WhatsApp · ${eng.byChannel30.call} calls`} />
        <StatCard label="Not reached" value={notReached.length} sub="No contact in 30 days" />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <section className="card overflow-hidden">
          <div className="card-pad pb-0 sm:pb-0">
            <CardHeader title="Follow up first" sub="No contact in 30 days — students who need help are on top" />
          </div>
          <ul className="mt-3 divide-y divide-ink/[0.06]">
            {followUp.length === 0 && <li className="px-5 py-8 text-center text-sm text-ink-muted">Every parent has been reached this month.</li>}
            {followUp.slice(0, 12).map(({ s, reasons }) => {
              const last = eng.lastContact.get(s.id);
              return (
                <li key={s.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                  <Link href={`/students/${s.id}`} className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-ink hover:underline">
                      {s.parentName || 'Parent'} <span className="font-normal text-ink-muted">· {s.name}</span>
                    </span>
                    <span className="block truncate text-[12px] text-ink-muted">
                      {last ? `Last: ${CHANNEL_LABEL[last.channel]}, ${formatDate(localDay(last.at), { year: false })}` : 'Never contacted'}
                      {reasons.length ? ` · ${reasons.map((r) => r.label).join(', ')}` : ''}
                    </span>
                  </Link>
                  {s.parentPhone && (
                    <a
                      className="icon-btn"
                      href={`https://wa.me/${whatsappNumber(s.parentPhone)}?text=${encodeURIComponent(
                        progressMessage(s, summaries.get(s.id)?.average ?? null, attendanceStats.get(s.id)?.percent ?? null, center.name, center.phone),
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => logContact(s.id, 'whatsapp', 'Check-in')}
                      aria-label={`WhatsApp ${s.parentName || 'parent'}`}
                    >
                      <WhatsAppLogo className="h-[18px] w-[18px]" />
                    </a>
                  )}
                  <button className="icon-btn" onClick={() => onLog(s)} aria-label="Log a call or meeting">
                    <NotebookPen className="h-4 w-4" strokeWidth={1.8} />
                  </button>
                </li>
              );
            })}
          </ul>
          {followUp.length > 12 && <p className="border-t border-ink/[0.06] px-5 py-3 text-[12px] text-ink-muted">+ {followUp.length - 12} more parents</p>}
        </section>

        <div className="space-y-4">
          <section className="card card-pad">
            <CardHeader title="Reached, by batch" sub="Share of parents contacted in 30 days" />
            <div className="mt-4">
              <BarList rows={byBatch} format={(v) => `${Math.round(v)}%`} />
            </div>
          </section>
          <section className="card card-pad">
            <CardHeader title="Recent activity" />
            <ul className="mt-3 space-y-2.5">
              {contacts.length === 0 && <li className="text-sm text-ink-muted">Nothing logged yet. WhatsApp messages sent from the app and portal visits appear here.</li>}
              {contacts.slice(0, 8).map((c) => {
                const s = studentById.get(c.studentId);
                return (
                  <li key={c.id} className="flex items-start gap-2.5 text-[13px]">
                    <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${c.channel === 'portal' ? 'bg-green' : 'bg-ink'}`} aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="text-ink">
                        {c.channel === 'portal' ? `${s?.parentName || 'Parent'} opened the portal` : `${CHANNEL_LABEL[c.channel]} with ${s?.parentName || 'parent'}`}
                      </span>
                      <span className="block truncate text-[12px] text-ink-muted">
                        {s?.name} · {relativeDay(localDay(c.at), today)}
                        {c.note ? ` · ${c.note}` : ''}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      </div>
      <p className="mt-3 text-[12px] text-ink-faint">
        Counted automatically: WhatsApp messages opened from the app and parent portal sign-ins. Calls and meetings count when you log them.
      </p>
    </>
  );
}

