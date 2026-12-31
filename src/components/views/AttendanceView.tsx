'use client';

import { CalendarCheck, Check, ChevronLeft, ChevronRight, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { BarList } from '@/components/charts/ColumnChart';
import { BatchPicker } from '@/components/attendance/BatchPicker';
import { Avatar, CardHeader, EmptyState, PageHeader, StatCard } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';
import { addDays, compareRoll, formatDate, formatTime, photoUrl, plural, relativeDay, todayISO, weekdayOf, whatsappNumber } from '@/lib/format';
import { attendanceByStudent, pooledAttendance } from '@/lib/insights';
import { useStore } from '@/lib/store';
import { WhatsAppLogo } from '@/components/ui/WhatsAppLogo';

export function AttendanceView() {
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();
  const { center, batches, students, classNames, attendance, attendanceStats, saveAttendance, deleteAttendance, logContact } = useStore();
  const today = todayISO();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(params.get('date') ?? '') ? params.get('date')! : today;
  const weekday = weekdayOf(date);
  const [showAll, setShowAll] = useState(false);

  const sessionOf = useMemo(() => {
    const m = new Map(attendance.filter((a) => a.date === date).map((a) => [a.batchId, a]));
    return (batchId: string) => m.get(batchId);
  }, [attendance, date]);

  const scheduled = batches.filter((b) => b.weekdays.includes(weekday));
  // Batches marked on an unscheduled day (extra class) still show up.
  const listed = showAll ? batches : batches.filter((b) => b.weekdays.includes(weekday) || sessionOf(b.id));
  const batchId = listed.find((b) => b.id === params.get('batch'))?.id ?? listed.find((b) => !sessionOf(b.id))?.id ?? listed[0]?.id ?? '';
  const batch = batches.find((b) => b.id === batchId);
  const session = batch ? sessionOf(batch.id) : undefined;

  const roster = useMemo(
    () =>
      students
        .filter((s) => s.batchId === batchId && s.status === 'active' && (!s.joinedOn || s.joinedOn <= date))
        .sort((a, b) => compareRoll(a.rollNumber, b.rollNumber)),
    [students, batchId, date],
  );

  const [absent, setAbsent] = useState<Set<string>>(new Set());
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    setAbsent(new Set(session?.absentIds ?? []));
    setDirty(false);
  }, [session, batchId, date]);

  const go = (next: { date?: string; batch?: string }) => {
    const q = new URLSearchParams();
    q.set('date', next.date ?? date);
    if (next.batch ?? (next.date ? '' : batchId)) q.set('batch', next.batch ?? batchId);
    router.replace(`/attendance?${q.toString()}`, { scroll: false });
  };

  const toggle = (id: string) => {
    setAbsent((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
    setDirty(true);
  };

  const future = date > today;
  const since30 = addDays(today, -30);
  const last30 = useMemo(() => attendanceByStudent(students, attendance, since30), [students, attendance, since30]);
  const active = students.filter((s) => s.status === 'active');
  const overall30 = pooledAttendance(active.map((s) => s.id), last30);
  const takenToday = scheduled.filter((b) => sessionOf(b.id)).length;
  const low = active
    .map((s) => ({ s, a: attendanceStats.get(s.id)! }))
    .filter(({ a }) => a && a.held >= 5 && a.percent !== null && a.percent < center.attendanceAlertPercent)
    .sort((x, y) => (x.a.percent ?? 0) - (y.a.percent ?? 0));
  // Lowest first, so the batches that need a word are always on top however many there are.
  const byBatch = batches
    .map((b) => ({
      label: `${classNames.get(b.classId) ?? ''} ${b.name}`.trim(),
      value: pooledAttendance(active.filter((s) => s.batchId === b.id).map((s) => s.id), last30).percent,
    }))
    .sort((a, b) => (a.value ?? 101) - (b.value ?? 101));
  const [allBatchRates, setAllBatchRates] = useState(false);

  function save() {
    if (!batch) return;
    saveAttendance(batch.id, date, roster.filter((s) => absent.has(s.id)).map((s) => s.id));
    setDirty(false);
    toast(`${batch.name}: ${roster.length - absent.size} present, ${absent.size} absent`);
    const next = listed.find((b) => b.id !== batch.id && !sessionOf(b.id));
    if (next) go({ batch: next.id });
  }

  const absentees = session ? roster.filter((s) => session.absentIds.includes(s.id)) : [];
  function absenceText(name: string, parent: string) {
    return `Hello ${parent || 'Parent'}, ${name.split(' ')[0]} was absent from ${batch?.name} class on ${formatDate(date, { weekday: true })}. Please let us know if everything is fine. — ${center.name}`;
  }

  if (batches.length === 0) {
    return (
      <div>
        <PageHeader title="Attendance" />
        <div className="card">
          <EmptyState
            icon={CalendarCheck}
            title="Add a batch first"
            description="Attendance is taken per batch, on the days it meets."
            action={<Link href="/batches" className="btn-primary btn-sm">Classes & batches</Link>}
          />
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Attendance"
        description={`${formatDate(date, { weekday: true })} · ${takenToday} of ${plural(scheduled.length, 'scheduled batch', 'scheduled batches')} marked`}
        actions={
          <div className="flex items-center gap-1">
            <button className="icon-btn" onClick={() => go({ date: addDays(date, -1) })} aria-label="Previous day">
              <ChevronLeft className="h-5 w-5" strokeWidth={1.8} />
            </button>
            <input
              type="date"
              className="input h-10 w-[150px] rounded-full py-0 text-[13px]"
              value={date}
              max={today}
              onChange={(e) => e.target.value && go({ date: e.target.value })}
              aria-label="Date"
            />
            <button className="icon-btn" onClick={() => go({ date: addDays(date, 1) })} disabled={date >= today} aria-label="Next day">
              <ChevronRight className="h-5 w-5" strokeWidth={1.8} />
            </button>
            {date !== today && (
              <button className="btn-ghost btn-sm" onClick={() => go({ date: today })}>
                Today
              </button>
            )}
          </div>
        }
      />

      {/* Picker and overview on the left, the roster (the actual work) on the right; on phones they stack. */}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
        <div className="min-w-0 lg:col-start-1 lg:row-start-1">
          <BatchPicker
            batches={listed}
            selectedId={batchId}
            sessionOf={sessionOf}
            classNames={classNames}
            countOf={(id) => students.filter((st) => st.batchId === id && st.status === 'active').length}
            onSelect={(id) => go({ batch: id })}
            scheduledCount={scheduled.length}
            markedCount={takenToday}
            canShowAll={scheduled.length < batches.length}
            showAll={showAll}
            onToggleAll={() => setShowAll((v) => !v)}
          />
        </div>

        <div className="min-w-0 space-y-4 lg:col-start-2 lg:row-span-2 lg:row-start-1">

          {batch && (
            <section className="card overflow-hidden">
              <div className="card-pad pb-3 sm:pb-3">
                <CardHeader
                  title={`${classNames.get(batch.classId)} · ${batch.name}`}
                  sub={`${batch.days} · ${formatTime(batch.startTime)} – ${formatTime(batch.endTime)}${
                    session ? ` · saved${dirty ? ', unsaved changes' : ''}` : ''
                  }`}
                  action={
                    <span className="num text-right text-sm">
                      <span className="font-display text-xl font-bold">{roster.length - absent.size}</span>
                      <span className="text-ink-muted">/{roster.length} present</span>
                    </span>
                  }
                />
                {future ? (
                  <p className="mt-3 rounded-xl bg-cream-soft p-3 text-[13px] text-ink-soft">This date is in the future — attendance can be marked on the day.</p>
                ) : (
                  <p className="mt-2 text-[12px] text-ink-muted">Everyone starts present. Tap a student to mark them absent.</p>
                )}
              </div>
              {roster.length === 0 ? (
                <p className="px-5 pb-6 text-sm text-ink-muted">No active students in this batch on this date.</p>
              ) : (
                <ul className="divide-y divide-ink/[0.06] border-t border-ink/[0.06]">
                  {roster.map((s) => {
                    const isAbsent = absent.has(s.id);
                    const a = attendanceStats.get(s.id);
                    return (
                      <li key={s.id}>
                        <button
                          disabled={future}
                          onClick={() => toggle(s.id)}
                          aria-pressed={isAbsent}
                          className={`flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors sm:px-5 ${
                            isAbsent ? 'bg-danger-tint/60' : 'hover:bg-cream-soft'
                          }`}
                        >
                          <Avatar name={s.name} size="sm" photo={photoUrl(s)} />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium text-ink">{s.name}</span>
                            <span className="num block truncate text-[12px] text-ink-muted">
                              {[s.rollNumber && `Roll ${s.rollNumber}`, a?.percent !== null && a?.percent !== undefined ? `${a.percent}% this year` : 'No history yet']
                                .filter(Boolean)
                                .join(' · ')}
                            </span>
                          </span>
                          <span
                            className={`inline-flex w-[92px] shrink-0 items-center justify-center gap-1 rounded-full py-1 text-[12px] font-semibold ${
                              isAbsent ? 'bg-danger text-white' : 'border border-ink/10 text-ink-soft'
                            }`}
                          >
                            {isAbsent ? <X className="h-3.5 w-3.5" strokeWidth={2.4} /> : <Check className="h-3.5 w-3.5 text-green" strokeWidth={2.4} />}
                            {isAbsent ? 'Absent' : 'Present'}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
              {!future && roster.length > 0 && (
                <div className="sticky bottom-16 flex flex-wrap items-center justify-end gap-2 border-t border-ink/[0.07] bg-white/95 px-4 py-3 backdrop-blur sm:px-5 lg:bottom-0">
                  {session && (
                    <button
                      className="mr-auto text-[13px] font-medium text-danger hover:underline"
                      onClick={() => {
                        deleteAttendance(batch.id, date);
                        toast('Attendance cleared for this day', 'info');
                      }}
                    >
                      Clear day
                    </button>
                  )}
                  {absent.size > 0 && (
                    <button
                      className="btn-ghost btn-sm"
                      onClick={() => {
                        setAbsent(new Set());
                        setDirty(true);
                      }}
                    >
                      All present
                    </button>
                  )}
                  <button className="btn-primary btn-sm" onClick={save} disabled={!!session && !dirty}>
                    {session ? (dirty ? 'Save changes' : 'Saved') : 'Save attendance'}
                  </button>
                </div>
              )}
            </section>
          )}

          {session && absentees.length > 0 && !dirty && (
            <section className="card card-pad">
              <CardHeader title="Tell absent students’ parents" sub="Opens WhatsApp with a message ready — you review it before sending." />
              <ul className="mt-3 divide-y divide-ink/[0.06]">
                {absentees.map((s) => (
                  <li key={s.id} className="flex items-center gap-3 py-2.5">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-ink">{s.name}</span>
                      <span className="block truncate text-[12px] text-ink-muted">{s.parentName || 'Parent'} · {s.parentPhone || 'no phone'}</span>
                    </span>
                    {s.parentPhone && (
                      <a
                        className="btn-ghost btn-sm"
                        href={`https://wa.me/${whatsappNumber(s.parentPhone)}?text=${encodeURIComponent(absenceText(s.name, s.parentName))}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => logContact(s.id, 'whatsapp', `Absent on ${formatDate(date, { year: false })}`)}
                      >
                        <WhatsAppLogo className="h-[18px] w-[18px]" />
                        WhatsApp
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <aside className="space-y-4 lg:col-start-1 lg:row-start-2">
          <StatCard
            label="Attendance, last 30 days"
            value={overall30.percent === null ? '—' : `${overall30.percent}%`}
            sub={`${overall30.present} of ${overall30.held} student-sessions`}
          />
          <section className="card card-pad">
            <CardHeader title="By batch" sub="Last 30 days, lowest first" />
            <div className="mt-4">
              <BarList rows={allBatchRates ? byBatch : byBatch.slice(0, 6)} marker={{ value: center.attendanceAlertPercent, label: 'Alert level' }} />
            </div>
            {byBatch.length > 6 && (
              <button className="mt-3 text-[13px] font-semibold text-ink hover:underline" onClick={() => setAllBatchRates((v) => !v)}>
                {allBatchRates ? 'Show lowest 6' : `Show all ${byBatch.length}`}
              </button>
            )}
          </section>
          <section className="card card-pad">
            <CardHeader title="Low attendance" sub={`Below ${center.attendanceAlertPercent}% this year`} />
            <ul className="mt-3 divide-y divide-ink/[0.06]">
              {low.length === 0 && <li className="py-4 text-center text-sm text-ink-muted">{active.some((s) => (attendanceStats.get(s.id)?.held ?? 0) >= 5) ? 'Everyone is above the line.' : 'Shows after 5 classes are marked.'}</li>}
              {low.slice(0, 8).map(({ s, a }) => (
                <li key={s.id}>
                  <Link href={`/students/${s.id}`} className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-cream-soft">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-ink">{s.name}</span>
                      <span className="block text-[12px] text-ink-muted">
                        {classNames.get(s.classId)} · missed {a.held - a.present} of {a.held}
                      </span>
                    </span>
                    <span className="num text-sm font-semibold text-danger">{a.percent}%</span>
                  </Link>
                </li>
              ))}
            </ul>
            {low.length > 8 && (
              <Link href="/insights?tab=weak" className="mt-2 inline-block text-[13px] font-semibold text-ink hover:underline">
                See all {low.length}
              </Link>
            )}
          </section>
          <p className="px-1 text-[12px] text-ink-faint">
            {relativeDay(date, today)} · attendance counts only days a batch was marked, from each student’s joining date.
          </p>
        </aside>
      </div>
    </div>
  );
}
