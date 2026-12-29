'use client';
import { CalendarCheck, UserPlus } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useUI } from '@/components/layout/ui-context';
import { Avatar, CardHeader, PageHeader, StatCard, TextLink } from '@/components/ui/primitives';
import { GetAppCard } from '@/components/billing/TrialBanner';
import { appApi, useAcademyMode } from '@/lib/appApi';
import { firstName, formatDate, formatShortDate, greeting, photoUrl, plural, todayISO } from '@/lib/format';
import { formatMoney } from '@/lib/region';
import { useStore } from '@/lib/store';
import { useTerms } from '@/lib/terms';
import { levelOf, useProgressData } from './ProgressView';

interface EventRow { id: string; kind: string; title: string; date: string; place: string; studentIds: string[] }

/** Home for academies that don't give marks (football, karate, dance, music…): today's classes, attendance, fees and levels. */
export function ActivityDashboard() {
  const { center, classes, batches, students, attendance, invoices, classNames, batchById } = useStore();
  const { openStudentForm } = useUI();
  const terms = useTerms();
  const mode = useAcademyMode();
  const { data: prog } = useProgressData();
  const [events, setEvents] = useState<EventRow[] | null>(null);
  useEffect(() => {
    appApi<{ events: EventRow[] }>('/api/app/owner/events')
      .then((r) => setEvents(r.events))
      .catch(() => setEvents([]));
  }, []);

  const today = todayISO();
  const weekday = new Date(`${today}T00:00:00`).getDay();
  const month = today.slice(0, 7);
  const active = students.filter((s) => s.status === 'active');

  const todays = batches
    .filter((b) => b.weekdays.includes(weekday) && (!b.startDate || b.startDate <= today) && (!b.endDate || b.endDate >= today))
    .sort((a, b) => a.startTime.localeCompare(b.startTime));
  const sessionToday = new Map(attendance.filter((a) => a.date === today).map((a) => [a.batchId, a]));
  const marked = todays.filter((b) => sessionToday.has(b.id)).length;

  // Attendance this month: present ÷ expected across marked sessions.
  const monthRate = useMemo(() => {
    let present = 0;
    let total = 0;
    for (const a of attendance) {
      if (!a.date.startsWith(month)) continue;
      const n = students.filter((s) => s.batchId === a.batchId && s.status === 'active').length;
      total += n;
      present += Math.max(0, n - a.absentIds.length);
    }
    return total ? Math.round((present / total) * 100) : null;
  }, [attendance, students, month]);

  const monthInv = invoices.filter((i) => i.month === month && i.status !== 'void');
  const collected = monthInv.filter((i) => i.status === 'paid').reduce((n, i) => n + i.total, 0);
  const billed = monthInv.reduce((n, i) => n + i.total, 0);
  const due = invoices.filter((i) => i.status === 'due');
  const overdue = due.filter((i) => i.dueOn < today);

  const ready = useMemo(() => {
    if (!prog) return [];
    return active
      .map((s) => ({ s, lv: levelOf(prog, s.id, s.batchId) }))
      .filter((r) => r.lv && !r.lv.finished && r.lv.total > 0 && r.lv.done === r.lv.total)
      .slice(0, 6);
  }, [prog, active]);

  const upcoming = (events ?? []).filter((e) => e.date >= today).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 4);
  const name = center.directorName ? firstName(center.directorName) : '';
  const word = mode?.progressWord ?? 'Progress';

  return (
    <div>
      <PageHeader
        title={
          <>
            {greeting()}
            {name ? ', ' : ''}
            {name && <span className="text-green">{name}</span>}
          </>
        }
        description={`${center.name} · ${formatDate(today, { weekday: true })}`}
        actions={
          <>
            <button className="btn-ghost btn-sm" onClick={() => openStudentForm()}>
              <UserPlus className="h-4 w-4" strokeWidth={1.8} />
              <span className="sm:hidden">Student</span>
              <span className="hidden sm:inline">Add student</span>
            </button>
            <Link href="/attendance" className="btn-primary btn-sm">
              <CalendarCheck className="h-4 w-4" strokeWidth={1.8} />
              Attendance
            </Link>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard
          label="Active students"
          value={active.length}
          sub={`${plural(batches.length, 'batch', 'batches')} · ${plural(classes.length, terms.level, terms.levels)}`}
          href="/students"
        />
        <StatCard label="Attendance today" value={todays.length ? `${marked}/${todays.length}` : '—'} sub={todays.length ? 'Batches marked' : 'No batches today'} href="/attendance" />
        <StatCard label="Attendance this month" value={monthRate === null ? '—' : `${monthRate}%`} href="/attendance" />
        <StatCard label="Fees this month" value={formatMoney(collected)} sub={billed ? `of ${formatMoney(billed)} billed` : 'Nothing billed yet'} href="/fees" />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        <section className="card card-pad">
          <CardHeader title="Today" sub={todays.length ? plural(todays.length, 'batch', 'batches') : undefined} action={<TextLink href="/attendance">Attendance</TextLink>} />
          {todays.length ? (
            <ul className="mt-3 divide-y divide-ink/10">
              {todays.map((b) => (
                <li key={b.id} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="min-w-0">
                    <span className="block truncate text-[14px] font-medium text-ink">
                      {classNames.get(b.classId)} · {b.name}
                    </span>
                    <span className="num block text-[12px] text-ink-muted">
                      {b.startTime}–{b.endTime}
                    </span>
                  </span>
                  <span className={`shrink-0 text-[12px] font-semibold ${sessionToday.has(b.id) ? 'text-ink' : 'text-ink-muted'}`}>
                    {sessionToday.has(b.id) ? `${sessionToday.get(b.id)!.absentIds.length} absent` : 'Not marked'}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-ink-muted">No batches today.</p>
          )}
        </section>

        <section className="card card-pad">
          <CardHeader title="Ready for next level" action={<TextLink href="/progress">{word}</TextLink>} />
          {ready.length ? (
            <ul className="mt-3 divide-y divide-ink/10">
              {ready.map(({ s, lv }) => (
                <li key={s.id}>
                  <Link href={`/students/${s.id}`} className="flex items-center gap-3 py-2.5">
                    <Avatar name={s.name} size="sm" photo={photoUrl(s)} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-medium text-ink">{s.name}</span>
                      <span className="block truncate text-[12px] text-ink-muted">
                        {lv!.current?.name} · {batchById.get(s.batchId)?.name}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-ink-muted">{prog ? 'No one yet.' : 'Loading…'}</p>
          )}
        </section>

        <section className="card card-pad">
          <CardHeader title="Fees due" sub={due.length ? `${formatMoney(due.reduce((n, i) => n + i.total, 0))} · ${plural(due.length, 'bill')}` : undefined} action={<TextLink href="/fees">Fees</TextLink>} />
          {due.length ? (
            <ul className="mt-3 divide-y divide-ink/10">
              {[...overdue, ...due.filter((i) => i.dueOn >= today)].slice(0, 5).map((i) => {
                const s = students.find((x) => x.id === i.studentId);
                return (
                  <li key={i.id} className="flex items-center justify-between gap-3 py-2.5">
                    <span className="min-w-0">
                      <span className="block truncate text-[14px] font-medium text-ink">{s?.name ?? 'Student'}</span>
                      <span className="block text-[12px] text-ink-muted">
                        {i.dueOn < today ? 'Overdue' : 'Due'} {formatShortDate(i.dueOn)}
                      </span>
                    </span>
                    <span className="num shrink-0 text-[13px] font-semibold text-ink">{formatMoney(i.total)}</span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-ink-muted">No fees due.</p>
          )}
        </section>

        <section className="card card-pad">
          <CardHeader title="Coming up" action={<TextLink href="/events">Events</TextLink>} />
          {upcoming.length ? (
            <ul className="mt-3 divide-y divide-ink/10">
              {upcoming.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="min-w-0">
                    <span className="block truncate text-[14px] font-medium text-ink">{e.title}</span>
                    <span className="block truncate text-[12px] text-ink-muted">
                      {e.place ? `${e.place} · ` : ''}
                      {plural(e.studentIds.length, 'student')}
                    </span>
                  </span>
                  <span className="shrink-0 text-[12px] font-semibold text-ink">{formatShortDate(e.date)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-ink-muted">{events ? 'No events planned.' : 'Loading…'}</p>
          )}
        </section>
      </div>

      <GetAppCard />
    </div>
  );
}
