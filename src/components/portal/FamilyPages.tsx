'use client';

import Link from 'next/link';
import {
  BookOpen,
  CalendarCheck,
  CalendarX2,
  Check,
  ChevronRight,
  Copy,
  FileText,
  Home,
  Images,
  KeyRound,
  LayoutGrid,
  Megaphone,
  NotebookPen,
  Paperclip,
  Printer,
  Ribbon,
  Trophy,
  Video,
  Wallet,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Attachments, useAttachPicker } from '@/components/app/Attachments';
import { EmptyState, Field } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';
import { ago } from '@/components/views/NoticesView';
import { certificateHtml, invoiceHtml, printHtml, receiptHtml, reportHtml, type Inst, type InvoiceDoc } from '@/lib/docs';
import { formatDate, gradeFor } from '@/lib/format';
import { portalApi } from '@/lib/portalApi';
import { formatMoney, localNow, region, localDay } from '@/lib/region';
import { FamilyProvider, addDays, dayLabel, dueLabel, monthLabel, time12, useFamily, type FamilyView, type FInvoice } from './familyData';
import { ChildSwitcher, ChildrenSection } from './FamilyChildren';
import { ListCard, PortalShell, PortalState, Section } from './PortalShell';
import { isUS, words } from '@/lib/region';

/* ---------- Frame ---------- */

export function FamilyLayout({ children }: { children: React.ReactNode }) {
  return (
    <FamilyProvider>
      <FamilyFrame>{children}</FamilyFrame>
    </FamilyProvider>
  );
}

function FamilyFrame({ children }: { children: React.ReactNode }) {
  const { me, view, error } = useFamily();
  if (!view) return <div className="mx-auto max-w-md p-6"><PortalState error={error} /></div>;
  const tabs = [
    { href: '/family', label: 'Home', icon: Home },
    { href: '/family/homework', label: view.words.homework, icon: BookOpen },
    { href: '/family/progress', label: view.journey ? view.words.progress : words().marks, icon: Ribbon },
    { href: '/family/fees', label: words().fees, icon: Wallet },
    { href: '/family/attendance', label: 'Attendance', icon: CalendarCheck },
    { href: '/family/more', label: 'More', icon: LayoutGrid },
  ];
  return (
    <PortalShell institute={view.center?.name || view.institute.name} who={`${view.student.name} · ${view.student.code}${me?.name && me.name !== view.student.name ? '' : ''}`} tabs={tabs} extra={<ChildSwitcher />}>
      {children}
    </PortalShell>
  );
}

/** Every page: the derived data, or a loading / error card. */
function useV() {
  return useFamily().view as FamilyView;
}

const instOf = (v: FamilyView): Inst => ({
  name: v.center?.name || v.institute.name,
  address: v.center?.address,
  phone: v.center?.phone,
  email: v.center?.email,
  website: v.branding?.website,
  logoUrl: v.branding?.logoUrl,
  signatory: v.branding?.signatory,
});
const section = (v: FamilyView) => [v.className, v.batch?.name].filter(Boolean).join(' · ');

export function Stat({ label, value, sub, tone, href }: { label: string; value: string; sub?: string; tone?: 'good' | 'bad'; href?: string }) {
  const body = (
    <>
      <div className="text-[12px] font-semibold uppercase tracking-wide text-ink-muted">{label}</div>
      <div className={`num mt-1 font-display text-2xl font-extrabold ${tone === 'good' ? 'text-green' : tone === 'bad' ? 'text-danger' : ''}`}>{value}</div>
      {sub && <div className="mt-0.5 text-[13px] text-ink-muted">{sub}</div>}
    </>
  );
  return href ? <Link href={href} className={`card card-pad block hover:border-brand/40 ${tone === 'bad' ? 'border-danger' : ''}`}>{body}</Link> : <div className="card card-pad">{body}</div>;
}

export function Row({ href, title, sub, right, onClick }: { href?: string; title: React.ReactNode; sub?: React.ReactNode; right?: React.ReactNode; onClick?: () => void }) {
  const inner = (
    <>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-semibold">{title}</div>
        {sub && <div className="truncate text-[13px] text-ink-muted">{sub}</div>}
      </div>
      {right}
      {(href || onClick) && <ChevronRight className="h-4 w-4 shrink-0 text-ink-muted" />}
    </>
  );
  const cls = 'flex w-full items-center gap-3 px-5 py-3 text-left';
  if (href) return <Link href={href} className={`${cls} hover:bg-cream-soft`}>{inner}</Link>;
  if (onClick) return <button type="button" onClick={onClick} className={`${cls} hover:bg-cream-soft`}>{inner}</button>;
  return <div className={cls}>{inner}</div>;
}

export const Pill = ({ text, kind }: { text: string; kind: 'green' | 'danger' | 'brand' | 'muted' }) => (
  <span className={`pill ${kind === 'green' ? 'pill-green' : kind === 'danger' ? 'pill-danger' : kind === 'muted' ? 'pill-muted' : 'pill-outline'} shrink-0`}>{text}</span>
);

/* ---------- Home ---------- */

export function FamilyHome() {
  const v = useV();
  const a = v.attendanceSince(30);
  const latest = v.results[0];
  const notice = v.notices[0];
  const isToday = v.nextClass === v.today;
  return (
    <div>
      <h1 className="font-display text-2xl font-extrabold">{v.student.name}</h1>
      <p className="mb-5 text-sm text-ink-muted">{section(v)}</p>
      <OnlineToday />
      <div className="card card-pad">
        <div className="text-[12px] font-semibold uppercase tracking-wide text-brand">{v.nextClass ? (isToday ? 'Today’s class' : 'Next class') : 'Classes'}</div>
        {v.batch && v.nextClass ? (
          <>
            <div className="mt-1 font-display text-xl font-bold">{isToday ? 'Today' : dayLabel(v.nextClass, v.today)}, {time12(v.batch.startTime)}–{time12(v.batch.endTime)}</div>
            <div className="text-[13px] text-ink-muted">{[v.teacher?.name, v.batch.room].filter(Boolean).join(' · ')}</div>
          </>
        ) : (
          <p className="mt-1 text-sm text-ink-muted">No classes in the next two weeks.</p>
        )}
      </div>
      <TodayInClass />
      <div className="mt-3 grid grid-cols-2 gap-3">
        <Stat label="Attendance" value={a ? `${a.percent}%` : '—'} sub={a ? `${a.present} of ${a.total} classes, 30 days` : 'Not marked yet'} tone={a ? (a.percent >= 75 ? 'good' : 'bad') : undefined} href="/family/attendance" />
        <Stat
          label="Fees due"
          value={formatMoney(v.dueTotal)}
          sub={v.due.length === 0 ? 'All paid' : v.overdue.length ? `${v.overdue.length} overdue` : `Due ${formatDate(v.due[v.due.length - 1].dueOn)}`}
          tone={v.overdue.length ? 'bad' : undefined}
          href="/family/fees"
        />
      </div>
      {v.journey && v.journey.levels.length > 0 && (
        <Link href="/family/progress" className="card card-pad mt-3 block hover:border-brand/40">
          <div className="text-[12px] font-semibold uppercase tracking-wide text-ink-muted">{v.words.level}</div>
          <div className="font-display text-lg font-bold">{v.journey.finished ? 'All levels completed' : v.journey.current?.name}</div>
          {!v.journey.finished && <div className="text-[13px] text-ink-muted">{v.journey.done} of {v.journey.total} skills learned · {v.awards.length} badge{v.awards.length === 1 ? '' : 's'}</div>}
        </Link>
      )}
      {v.upcomingEvents[0] && (
        <Link href="/family/progress" className="card card-pad mt-3 block hover:border-brand/40">
          <div className="text-[12px] font-semibold uppercase tracking-wide text-brand">Coming up</div>
          <div className="text-sm font-semibold">{v.upcomingEvents[0].title}</div>
          <div className="text-[13px] text-ink-muted">{[dayLabel(v.upcomingEvents[0].date, v.today), v.upcomingEvents[0].place].filter(Boolean).join(' · ')}</div>
        </Link>
      )}
      {v.gallery[0] && Date.parse(`${v.today}T23:59:59Z`) - Date.parse(v.gallery[0].at) < 7 * 86400_000 && (
        <Link href="/family/gallery" className="card card-pad mt-3 flex items-center gap-3 hover:border-brand/40">
          <Images className="h-5 w-5 text-brand" />
          <div className="min-w-0 flex-1"><div className="text-sm font-semibold">New class photos</div><div className="truncate text-[13px] text-ink-muted">{v.gallery[0].caption || 'Shared by the teacher'}</div></div>
          <ChevronRight className="h-4 w-4 text-ink-muted" />
        </Link>
      )}
      <Section title={v.words.homework} right={v.homeworkDue.length ? `${v.homeworkDue.length} due` : undefined}>
        <ListCard>
          {v.homeworkDue.length === 0 ? <p className="px-5 py-4 text-sm text-ink-muted">No {v.words.homework.toLowerCase()} due</p> : v.homeworkDue.slice(0, 3).map((h) => (
            <Row key={h.id} href={`/family/homework/${h.id}`} title={h.title} sub={<span className={h.dueOn === v.today ? 'text-brand' : ''}>{dueLabel(h.dueOn, v.today)}</span>} right={h.files.length ? <Paperclip className="h-4 w-4 text-ink-muted" /> : undefined} />
          ))}
        </ListCard>
      </Section>
      {latest && (
        <Section title="Latest result">
          <Link href="/family/progress" className="card card-pad flex items-center gap-3 hover:border-brand/40">
            <div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold">{latest.name}</div><div className="text-[13px] text-ink-muted">{[latest.subject, formatDate(latest.date)].filter(Boolean).join(' · ')}</div></div>
            <div className="num font-display text-xl font-bold">{latest.absent ? 'Absent' : `${latest.marks}/${latest.maxMarks}`}</div>
          </Link>
        </Section>
      )}
      {notice && (
        <Section title="Latest notice">
          <Link href="/family/notices" className="card card-pad block hover:border-brand/40">
            <div className="text-sm font-semibold">{notice.title}</div>
            {notice.body && <p className="mt-1 text-[13px] text-ink-muted">{notice.body.length > 160 ? `${notice.body.slice(0, 160)}…` : notice.body}</p>}
          </Link>
        </Section>
      )}
    </div>
  );
}

/* ---------- Online classes and lesson notes (cards on Home + own pages) ---------- */

export interface OClass { id: string; label: string; subject: string; teacher: string; date: string; start: string; end: string; link: string; provider: string; note: string; status: 'scheduled' | 'cancelled' }
export interface LNote { id: string; subject: string; teacher: string; date: string; body: string; files: Parameters<typeof Attachments>[0]['files']; at: string }

export function usePortalList<T>(path: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const reload = useCallback(() => portalApi<T>(path).then((d) => { setData(d); setError(''); }).catch((e) => setError((e as Error).message)), [path]);
  useEffect(() => {
    reload();
  }, [reload]);
  return { data, error, reload };
}

export const oTitle = (c: OClass) => [c.subject, c.label].filter(Boolean).join(' – ') || 'Online class';
export function oPhase(c: OClass) {
  if (c.status === 'cancelled') return 'cancelled';
  const now = localNow();
  const t = `${now.date}T${now.hhmm}`;
  const start = `${c.date}T${c.start}`;
  const end = `${c.date}T${c.end}`;
  const soon = new Date(Date.parse(`${c.date}T${c.start}:00Z`) - 15 * 60_000).toISOString().slice(0, 16);
  if (t >= end) return 'done';
  if (t >= start) return 'live';
  if (t >= soon) return 'soon';
  return 'upcoming';
}

function OnlineToday() {
  const v = useV();
  const { data } = usePortalList<{ classes: OClass[] }>('/api/app/online-classes');
  const today = (data?.classes ?? []).filter((c) => c.date === v.today && c.status === 'scheduled' && oPhase(c) !== 'done');
  if (!today.length) return null;
  return (
    <div className="mb-3 space-y-2">
      {today.map((c) => {
        const p = oPhase(c);
        return p === 'live' || p === 'soon' ? (
          <div key={c.id} className="rounded-2xl bg-brand p-4 text-white">
            <div className="text-[12px] font-semibold uppercase tracking-wide">{p === 'live' ? 'Online class is on' : 'Online class starting soon'}</div>
            <div className="mt-1 font-display text-lg font-bold">{oTitle(c)}</div>
            <div className="text-[13px] opacity-90">{time12(c.start)}–{time12(c.end)}{c.note ? ` · ${c.note}` : ''}</div>
            {c.link && <a href={c.link} target="_blank" rel="noreferrer" className="mt-3 inline-block rounded-full bg-white px-5 py-2 text-sm font-bold text-brand">Join now</a>}
          </div>
        ) : (
          <Link key={c.id} href="/family/online" className="card card-pad flex items-center gap-3 hover:border-brand/40">
            <Video className="h-5 w-5 text-brand" />
            <div className="min-w-0 flex-1"><div className="text-sm font-semibold">Online class today at {time12(c.start)}</div><div className="truncate text-[13px] text-ink-muted">{oTitle(c)} · Join opens 15 min before</div></div>
          </Link>
        );
      })}
    </div>
  );
}

function TodayInClass() {
  const v = useV();
  const { data } = usePortalList<{ notes: LNote[] }>('/api/app/lesson-notes');
  const list = (data?.notes ?? []).filter((n) => n.date === v.today);
  if (!list.length) return null;
  const n = list[0];
  return (
    <Link href="/family/lessons" className="card card-pad mt-3 block border-brand/30 hover:border-brand/60">
      <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wide text-brand"><NotebookPen className="h-4 w-4" /> Today in class{list.length > 1 ? ` · ${list.length} notes` : ''}</div>
      {n.subject && <div className="mt-1 text-sm font-semibold">{n.subject}</div>}
      <p className="mt-1 line-clamp-3 text-sm text-ink-soft">{n.body}</p>
    </Link>
  );
}

export function FamilyOnline() {
  const v = useV();
  const { data, error } = usePortalList<{ classes: OClass[] }>('/api/app/online-classes');
  if (!data) return <PortalState error={error} />;
  const list = [...data.classes].sort((a, b) => `${a.date}${a.start}`.localeCompare(`${b.date}${b.start}`));
  const ahead = list.filter((c) => oPhase(c) !== 'done' && c.status === 'scheduled');
  const past = list.filter((c) => !ahead.includes(c)).reverse();
  const row = (c: OClass) => {
    const p = oPhase(c);
    return (
      <div key={c.id} className="flex items-center gap-3 px-5 py-3">
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold">{oTitle(c)}</div>
          <div className="truncate text-[13px] text-ink-muted">{[dayLabel(c.date, v.today), `${time12(c.start)}–${time12(c.end)}`, c.provider === 'zoom' ? 'Zoom' : 'Google Meet', c.teacher].filter(Boolean).join(' · ')}</div>
          {c.note && <div className="text-[13px] text-ink-muted">{c.note}</div>}
        </div>
        {p === 'cancelled' ? <Pill text="Cancelled" kind="muted" /> : p === 'done' ? <Pill text="Done" kind="muted" /> : (p === 'live' || p === 'soon') && c.link ? (
          <a className="btn btn-primary btn-sm" href={c.link} target="_blank" rel="noreferrer">Join</a>
        ) : <Pill text="Upcoming" kind="brand" />}
      </div>
    );
  };
  return (
    <div>
      <h1 className="mb-1 font-display text-2xl font-extrabold">Online classes</h1>
      <Section title="Upcoming"><ListCard>{ahead.length ? ahead.map(row) : <EmptyState icon={Video} title="No online classes coming up" />}</ListCard></Section>
      {past.length > 0 && <Section title="Past"><ListCard>{past.slice(0, 20).map(row)}</ListCard></Section>}
    </div>
  );
}

export function FamilyLessons() {
  const { data, error } = usePortalList<{ notes: LNote[] }>('/api/app/lesson-notes');
  if (!data) return <PortalState error={error} />;
  return (
    <div>
      <h1 className="mb-1 font-display text-2xl font-extrabold">Lesson notes</h1>
      {data.notes.length === 0 ? <div className="card"><EmptyState icon={NotebookPen} title="No lesson notes yet" description="The teacher's notes from each class show here." /></div> : (
        <div className="space-y-3">
          {data.notes.map((n) => (
            <div key={n.id} className="card card-pad">
              <div className="text-[13px] font-semibold text-brand">{formatDate(n.date, { weekday: true, year: true })}{n.subject ? ` · ${n.subject}` : ''}</div>
              <p className="mt-1 whitespace-pre-line text-sm">{n.body}</p>
              <Attachments files={n.files} compact />
              <div className="mt-2 text-[12px] text-ink-muted">{n.teacher}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------- Homework ---------- */

export function FamilyHomework() {
  const v = useV();
  const past = v.homework.filter((h) => h.dueOn < v.today).sort((a, b) => b.dueOn.localeCompare(a.dueOn));
  const row = (h: FamilyView['homework'][number]) => (
    <Row key={h.id} href={`/family/homework/${h.id}`} title={h.title} sub={<span className={h.dueOn === v.today ? 'text-brand' : ''}>{dueLabel(h.dueOn, v.today)}{h.files.length ? ' · 📎' : ''}</span>} right={h.done ? <Pill text="Done" kind="green" /> : undefined} />
  );
  return (
    <div>
      <h1 className="mb-4 font-display text-2xl font-extrabold">{v.words.homework}</h1>
      <Section title="Due"><ListCard>{v.homeworkDue.length ? v.homeworkDue.map(row) : <EmptyState icon={BookOpen} title={`No ${v.words.homework.toLowerCase()} due`} />}</ListCard></Section>
      {past.length > 0 && <Section title="Past"><ListCard>{past.slice(0, 30).map(row)}</ListCard></Section>}
    </div>
  );
}

export function FamilyHomeworkDetail({ id }: { id: string }) {
  const v = useV();
  const h = v.homework.find((x) => x.id === id);
  if (!h) return <div className="card card-pad text-sm text-ink-muted">Not found <Link className="text-brand underline" href="/family/homework">Back</Link></div>;
  return (
    <div className="max-w-2xl">
      <Link href="/family/homework" className="mb-3 inline-block text-sm text-ink-muted hover:text-ink">← {v.words.homework}</Link>
      <div className="card card-pad">
        <div className="flex items-center justify-between gap-3">
          <span className={`text-sm font-semibold ${h.dueOn < v.today ? 'text-ink-muted' : 'text-brand'}`}>{dueLabel(h.dueOn, v.today)}</span>
          {h.done && <Pill text="Teacher marked done" kind="green" />}
        </div>
        <h1 className="mt-2 font-display text-xl font-bold">{h.title}</h1>
        {h.body && <p className="mt-2 whitespace-pre-line text-sm">{h.body}</p>}
        <Attachments files={h.files} />
        <div className="mt-3 text-[12px] text-ink-muted">{[v.teacher?.name, `given ${ago(h.at)}`].filter(Boolean).join(' · ')}</div>
      </div>
    </div>
  );
}

/* ---------- Progress / marks ---------- */

export function FamilyProgress() {
  const v = useV();
  return (
    <div>
      <h1 className="mb-4 font-display text-2xl font-extrabold">{v.journey ? `${v.first}’s progress` : 'Exam results'}</h1>
      {v.journey ? (
        <>
          <Journey v={v} />
          <Awards v={v} />
          <Events v={v} />
          {v.results.length > 0 && <Results v={v} />}
        </>
      ) : (
        <>
          {v.school && <TermResults v={v} />}
          {v.school?.sportsTeams?.length ? <SportsTeams v={v} /> : null}
          <Results v={v} />
          <Awards v={v} />
          <Events v={v} />
        </>
      )}
    </div>
  );
}

function Journey({ v }: { v: FamilyView }) {
  const j = v.journey;
  if (!j || !j.levels.length) return null;
  const pct = j.total ? Math.round((j.done / j.total) * 100) : 0;
  return (
    <>
      <div className="card card-pad">
        <div className="text-[12px] font-semibold uppercase tracking-wide text-brand">{v.activity.label} · {j.finished ? 'All done' : 'Now learning'}</div>
        <div className="mt-1 font-display text-xl font-bold">{j.finished ? `Completed every ${v.words.level.toLowerCase()}` : j.current?.name}</div>
        {!j.finished && (
          <>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-cream-line"><div className="h-full rounded-full bg-green" style={{ width: `${pct}%` }} /></div>
            <div className="mt-1 text-[13px] text-ink-muted">{j.done} of {j.total} skills learned</div>
            <ul className="mt-3 space-y-1.5">
              {j.current?.skills.map((k) => {
                const on = j.skillsDone.includes(k.id);
                return <li key={k.id} className={`flex items-center gap-2 text-sm ${on ? '' : 'text-ink-muted'}`}><span className={`grid h-5 w-5 place-items-center rounded-full ${on ? 'bg-green text-white' : 'border border-cream-line'}`}>{on && <Check className="h-3 w-3" />}</span>{k.name}</li>;
              })}
            </ul>
          </>
        )}
      </div>
      <Section title={v.words.level === 'Belt' ? 'Belt path' : `All ${v.words.level.toLowerCase()}s`}>
        <ListCard>
          {j.levels.map((l, i) => {
            const passed = j.finished || i < j.index;
            const now = !j.finished && i === j.index;
            return (
              <div key={l.id} className="flex items-center gap-3 px-5 py-2.5">
                <span className={`grid h-5 w-5 place-items-center rounded-full ${passed ? 'bg-green text-white' : now ? 'border-2 border-brand' : 'border border-cream-line'}`}>{passed && <Check className="h-3 w-3" />}</span>
                <span className={`flex-1 text-sm ${now ? 'font-semibold' : passed ? '' : 'text-ink-muted'}`}>{l.name}</span>
                {now && <Pill text="Now" kind="brand" />}
              </div>
            );
          })}
        </ListCard>
      </Section>
    </>
  );
}

function Awards({ v }: { v: FamilyView }) {
  if (!v.awards.length) return null;
  const print = (a: FamilyView['awards'][number]) => printHtml(certificateHtml(instOf(v), { kind: a.kind === 'event' ? 'event' : 'level', name: v.student.name, title: a.title, detail: a.detail, date: localDay(a.at), by: a.by }), true);
  return (
    <Section title="Badges & certificates">
      <ListCard>
        {v.awards.map((a) => (
          <Row key={a.id} onClick={() => print(a)} title={<span className="inline-flex items-center gap-2">{a.kind === 'event' ? <Trophy className="h-4 w-4 text-brand" /> : <Ribbon className="h-4 w-4 text-brand" />}{a.title}</span>} sub={`${a.detail} · ${formatDate(localDay(a.at))}`} right={<span className="text-[13px] font-semibold text-brand">Certificate</span>} />
        ))}
      </ListCard>
    </Section>
  );
}

function Events({ v }: { v: FamilyView }) {
  if (!v.events.length) return null;
  const list = [...v.upcomingEvents, ...v.events.filter((e) => e.date < v.today)];
  return (
    <Section title="Events">
      <ListCard>
        {list.slice(0, 10).map((e) => (
          <Row key={e.id} title={e.title} sub={[dayLabel(e.date, v.today), e.place].filter(Boolean).join(' · ')} right={e.result ? <Pill text={e.result} kind={e.result === 'Absent' ? 'muted' : 'green'} /> : e.date >= v.today ? <Pill text="Upcoming" kind="brand" /> : undefined} />
        ))}
      </ListCard>
    </Section>
  );
}

/** Same rule as the website and the app: a school's bands, otherwise the academy's grading scale (US: A–F either way). */
const gradeOf = (pct: number, b: { A: number; B: number; C: number; D: number } | null, scale?: Record<string, number> | null) =>
  !b || isUS() ? gradeFor(pct, { aPlus: 90, a: 80, bPlus: 70, b: 60, c: 50, ...(scale ?? {}) }) : pct >= b.A ? 'A' : pct >= b.B ? 'B' : pct >= b.C ? 'C' : pct >= b.D ? 'D' : 'E';

function Results({ v }: { v: FamilyView }) {
  const scored = v.results.filter((r) => !r.absent && r.marks != null);
  const avg = scored.length ? Math.round(scored.reduce((n, r) => n + (Number(r.marks) / r.maxMarks) * 100, 0) / scored.length) : null;
  const bands = v.school?.gradeBands ?? null;
  return (
    <>
      {avg != null && (
        <div className="mt-6 grid grid-cols-2 gap-3">
          <Stat label="Average score" value={`${avg}%`} />
          <Stat label="Exams" value={String(v.results.length)} />
        </div>
      )}
      {v.upcoming.length > 0 && (
        <Section title="Upcoming exams">
          <ListCard>{v.upcoming.slice(0, 5).map((e) => <Row key={e.id} title={e.name} sub={[e.subject, `out of ${e.maxMarks}`].filter(Boolean).join(' · ')} right={<span className="text-sm font-semibold">{dayLabel(e.date, v.today)}</span>} />)}</ListCard>
        </Section>
      )}
      <Section title={v.school ? 'Class tests & exams' : 'Results'}>
        {v.results.length === 0 ? <div className="card"><EmptyState icon={Ribbon} title="No results yet" description="No marks yet" /></div> : (
          <div className="space-y-2">
            {v.results.map((r) => {
              const pct = r.marks != null ? Math.round((Number(r.marks) / r.maxMarks) * 100) : null;
              return (
                <div key={r.examId} className="card card-pad">
                  <div className="flex items-center gap-3">
                    <div className="min-w-0 flex-1"><div className="text-sm font-semibold">{r.name}</div><div className="text-[13px] text-ink-muted">{[r.subject, formatDate(r.date)].filter(Boolean).join(' · ')}</div></div>
                    <div className="text-right">
                      <div className={`num font-display text-xl font-bold ${r.absent ? 'text-danger' : ''}`}>{r.absent ? 'Absent' : `${r.marks}/${r.maxMarks}`}</div>
                      {pct != null && <div className="text-[13px] text-ink-muted">{pct}% · {gradeOf(pct, bands, v.center?.gradingScale)}</div>}
                    </div>
                  </div>
                  {!r.absent && r.of > 0 && (
                    <div className="mt-2 flex gap-6 text-[13px] text-ink-muted">
                      {r.rank && !v.school ? <span>Rank <b className="text-ink">{r.rank} of {r.of}</b></span> : null}
                      {r.highest != null && <span>Highest <b className="text-ink">{r.highest}</b></span>}
                      {r.average != null && <span>Class average <b className="text-ink">{r.average}</b></span>}
                    </div>
                  )}
                  {r.remarks && <p className="mt-2 text-[13px] text-ink-muted">“{r.remarks}”</p>}
                </div>
              );
            })}
          </div>
        )}
      </Section>
    </>
  );
}

function TermResults({ v }: { v: FamilyView }) {
  const list = [...(v.school?.termResults ?? [])].reverse();
  const print = (t: (typeof list)[number]) =>
    printHtml(reportHtml(instOf(v), { term: t.term, board: v.school?.board, publishedAt: t.publishedAt, student: { name: v.student.name, code: v.student.code, section: section(v), roll: v.student.rollNumber }, subjects: t.subjects, total: t.total, max: t.max, percent: t.percent, grade: t.grade, pe: t.pe, remark: t.remark, classTeacher: v.teacher?.name, bands: v.school!.gradeBands, gpa: t.gpa }));
  return (
    <Section title="Term results">
      {list.length === 0 ? <div className="card"><EmptyState icon={FileText} title="No term result yet"/></div> : (
        <div className="space-y-3">
          {list.map((t) => (
            <div key={t.term} className="card overflow-hidden">
              <div className="flex items-center gap-3 bg-cream-soft px-5 py-3">
                <div className="flex-1"><div className="font-display font-bold">{t.term}</div><div className="text-[13px] text-ink-muted">{t.percent != null ? `Total ${t.total}/${t.max} · ${t.percent}%` : 'Marks not entered'}</div></div>
                {t.grade && <span className="grid h-10 w-10 place-items-center rounded-full bg-brand font-display text-lg font-bold text-white">{t.grade}</span>}
              </div>
              <div className="divide-y divide-cream-line">
                {t.subjects.map((x) => (
                  <div key={x.subjectId} className="flex items-center gap-3 px-5 py-2 text-sm">
                    <span className="flex-1">{x.name}</span><span className="num">{x.absent ? 'Absent' : x.marks != null ? `${x.marks}/${x.max}` : '—'}</span><span className="w-6 text-center font-semibold">{x.grade ?? ''}</span>
                  </div>
                ))}
                {t.pe && <div className="flex items-center gap-3 px-5 py-2 text-sm"><span className="flex-1">Physical Education{t.pe.remark ? <span className="block text-[13px] text-ink-muted">{t.pe.remark}</span> : null}</span><span className="w-6 text-center font-semibold">{t.pe.grade}</span></div>}
                {t.remark && <div className="px-5 py-3 text-sm"><span className="label">{words().classTeacher}’s remark</span>“{t.remark}”</div>}
              </div>
              <button type="button" className="flex w-full items-center gap-2 border-t border-cream-line px-5 py-3 text-sm font-semibold text-brand hover:bg-cream-soft" onClick={() => print(t)}>
                <Printer className="h-4 w-4" /> Report card · print or save as PDF
              </button>
            </div>
          ))}
        </div>
      )}
    </Section>
  );
}

function SportsTeams({ v }: { v: FamilyView }) {
  return (
    <Section title="Sports teams">
      <div className="space-y-3">
        {(v.school?.sportsTeams ?? []).map((t) => (
          <div key={t.id} className="card card-pad">
            <div className="text-sm font-semibold">{t.sport} · {t.name}</div>
            <div className="text-[13px] text-ink-muted">{[t.coach ? `Coach ${t.coach}` : '', t.practice.held ? `Practice ${t.practice.present}/${t.practice.held} attended` : ''].filter(Boolean).join(' · ')}</div>
            {t.level && <div className="text-[13px]">{t.level.finished ? 'All levels complete' : `${t.level.name} · ${t.level.done}/${t.level.total} skills`}</div>}
            {t.matches.map((m) => <div key={m.id} className="mt-1 flex text-[13px]"><span className="flex-1">{m.title}</span><span className={m.result && !['Lost', 'Absent', 'Participated'].includes(m.result) ? 'text-green' : 'text-ink-muted'}>{m.result ?? formatDate(m.date)}</span></div>)}
            {t.fitness.slice(0, 4).map((f, k) => <div key={k} className="text-[13px] text-ink-muted">{f.test}: {f.value} {f.unit} · {formatDate(f.date)}</div>)}
          </div>
        ))}
      </div>
    </Section>
  );
}

/* ---------- Fees ---------- */

export function FamilyFees() {
  const v = useV();
  const paid = v.invoices.filter((i) => i.status === 'paid').sort((a, b) => (b.paidOn ?? '').localeCompare(a.paidOn ?? ''));
  const due = [...v.due].sort((a, b) => a.dueOn.localeCompare(b.dueOn));
  return (
    <div>
      <h1 className="mb-4 font-display text-2xl font-extrabold">{words().fees}</h1>
      <div className={`card card-pad ${v.overdue.length ? 'border-danger' : ''}`}>
        <div className="text-[12px] font-semibold uppercase tracking-wide text-ink-muted">Total due</div>
        <div className={`num font-display text-3xl font-extrabold ${v.overdue.length ? 'text-danger' : ''}`}>{formatMoney(v.dueTotal)}</div>
        <p className="text-sm text-ink-muted">{due.length === 0 ? 'Nothing to pay. Thank you!' : v.overdue.length ? `${v.overdue.length} fee${v.overdue.length > 1 ? 's are' : ' is'} past the due date.` : `Next due ${formatDate(due[0].dueOn, { weekday: true })}.`}</p>
        {due.length > 0 && <PayOptions v={v} />}
      </div>
      {due.length > 0 && <Section title="Due"><ListCard>{due.map((i) => <FeeRow key={i.id} i={i} v={v} />)}</ListCard></Section>}
      {/* A part payment shows on its bill above (with its receipt), so "No payments yet" would be wrong there. */}
      {(paid.length > 0 || !due.some((i) => (i.paid ?? 0) > 0)) && (
        <Section title="Paid"><ListCard>{paid.length ? paid.map((i) => <FeeRow key={i.id} i={i} v={v} />) : <EmptyState icon={Wallet} title="No payments yet" />}</ListCard></Section>
      )}
    </div>
  );
}

function docOf(v: FamilyView, i: FInvoice): InvoiceDoc {
  const paid = i.paid ?? (i.status === 'paid' ? i.total : 0);
  const pays = i.payments?.length ? i.payments : i.status === 'paid' && i.paidOn ? [{ id: i.id, invoiceId: i.id, number: i.number, amount: i.total, method: i.method ?? 'cash', reference: i.reference ?? '', paidOn: i.paidOn, at: i.paidOn }] : [];
  return {
    number: i.number, title: i.term ? `${i.term} fee` : monthLabel(i.month), issuedOn: i.issuedOn, dueOn: i.dueOn, items: i.items, total: i.total, paid, balance: i.balance ?? Math.max(0, i.total - paid), status: i.status,
    student: { name: v.student.name, code: v.student.code, section: section(v), parent: v.student.parentName },
    payments: pays.map((p) => ({ number: p.number, amount: p.amount, method: p.method, paidOn: p.paidOn, reference: p.reference })),
    upiId: region().india ? v.center?.upiId : undefined, today: v.today,
  };
}

function FeeRow({ i, v }: { i: FInvoice; v: FamilyView }) {
  const isPaid = i.status === 'paid';
  const late = !isPaid && i.dueOn < v.today;
  const doc = docOf(v, i);
  return (
    <div className="flex flex-wrap items-center gap-3 px-5 py-3">
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold">{i.term ? `${i.term} fee` : monthLabel(i.month)}</div>
        <div className={`text-[13px] ${late ? 'text-danger' : 'text-ink-muted'}`}>{isPaid ? `Paid ${formatDate(i.paidOn ?? i.issuedOn)}` : `${(i.paid ?? 0) > 0 ? `Paid ${formatMoney(i.paid ?? 0)} · ` : ''}${late ? 'Was due' : 'Due'} ${formatDate(i.dueOn)}`}</div>
      </div>
      <div className="text-right">
        <div className="num text-sm font-bold">{formatMoney(isPaid ? i.total : i.balance ?? i.total)}</div>
        <Pill text={isPaid ? 'Paid' : late ? 'Overdue' : (i.paid ?? 0) > 0 ? 'Part paid' : 'Due'} kind={isPaid ? 'green' : late ? 'danger' : 'brand'} />
      </div>
      <div className="flex gap-1">
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => printHtml(invoiceHtml(instOf(v), doc))}><Printer className="h-4 w-4" /> Invoice</button>
        {doc.payments.map((p, k) => (
          <button key={k} type="button" className="btn btn-ghost btn-sm" onClick={() => printHtml(receiptHtml(instOf(v), doc, p, Math.max(0, doc.total - doc.payments.slice(0, k + 1).reduce((n, x) => n + x.amount, 0))))}><Printer className="h-4 w-4" /> Receipt{doc.payments.length > 1 ? ` ${k + 1}` : ''}</button>
        ))}
      </div>
    </div>
  );
}

function CopyRow({ label, value }: { label: string; value: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="flex items-center gap-3 py-1.5">
      <div className="min-w-0 flex-1"><div className="text-[12px] text-ink-muted">{label}</div><div className="select-all text-sm font-semibold">{value}</div></div>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => { navigator.clipboard?.writeText(value).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); }); }}>
        {done ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {done ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
}

/** Same ways to pay as in the phone app: UPI (India), the institute's pay link, bank details. */
function PayOptions({ v }: { v: FamilyView }) {
  const p = v.payment;
  const upi = region().india && v.center?.upiId && p?.upiButton !== false ? v.center.upiId : '';
  const note = `${v.student.name} ${v.student.code}`.trim();
  const upiLink = upi ? `upi://pay?${[`pa=${encodeURIComponent(upi)}`, `pn=${encodeURIComponent((v.center?.name ?? v.institute.name).slice(0, 40))}`, `am=${v.dueTotal.toFixed(2)}`, 'cu=INR', `tn=${encodeURIComponent(note.slice(0, 60))}`].join('&')}` : '';
  if (!upi && !p?.bank && !p?.link) {
    return <p className="mt-3 rounded-xl bg-cream-soft p-3 text-[13px] text-ink-soft">Please pay at the institute{v.center?.phone ? ` (${v.center.phone})` : ''}.</p>;
  }
  return (
    <div className="mt-4 space-y-3">
      <div className="flex flex-wrap gap-2">
        {upi && <a className="btn btn-primary" href={upiLink}>Pay by UPI</a>}
        {p?.link && <a className={`btn ${upi ? 'btn-ghost' : 'btn-primary'}`} href={p.link.url} target="_blank" rel="noreferrer">{p.link.label || 'Pay now'}</a>}
      </div>
      {upi && <p className="text-[13px] text-ink-muted">“Pay by UPI” opens GPay, PhonePe or Paytm on a phone. On a computer, pay UPI ID <b className="text-ink">{upi}</b> from your phone.</p>}
      {p?.bank && (
        <div className="rounded-xl border border-cream-line p-3">
          <div className="mb-1 text-sm font-semibold">Bank transfer</div>
          {p.bank.accountName && <CopyRow label="Account name" value={p.bank.accountName} />}
          {p.bank.bankName && <CopyRow label="Bank" value={p.bank.bankName} />}
          {p.bank.accountNumber && <CopyRow label="Account / IBAN" value={p.bank.accountNumber} />}
          {p.bank.bankCode && <CopyRow label={region().india ? 'IFSC' : 'Bank code'} value={p.bank.bankCode} />}
          {p.bank.note && <p className="mt-1 text-[13px] text-ink-muted">{p.bank.note}</p>}
        </div>
      )}
      <p className="text-[13px] text-ink-muted">Please write “{note}” as the reference. After you pay, the institute marks it paid and the receipt shows here.</p>
    </div>
  );
}

/* ---------- Attendance ---------- */

export interface LeaveItem { id: string; from: string; to: string; days: number; reason: string; detail: string; status: 'pending' | 'approved' | 'declined' | 'cancelled'; decidedBy: string; decisionNote: string; files: Parameters<typeof Attachments>[0]['files']; at: string }

export function FamilyAttendance() {
  const v = useV();
  const { data: leave } = usePortalList<{ leave?: LeaveItem[] }>('/api/app/leave');
  const onLeave = (d: string) => (leave?.leave ?? []).some((l) => l.status === 'approved' && l.from <= d && l.to >= d);
  const a30 = v.attendanceSince(30);
  const all = v.attendanceSince(3650);
  const months = new Map<string, { date: string; present: boolean }[]>();
  for (const r of v.attendance) months.set(r.date.slice(0, 7), [...(months.get(r.date.slice(0, 7)) ?? []), r]);
  return (
    <div>
      <h1 className="mb-4 font-display text-2xl font-extrabold">Attendance</h1>
      <div className="grid grid-cols-3 gap-3">
        <Stat label="Last 30 days" value={a30 ? `${a30.percent}%` : '—'} tone={a30 ? (a30.percent >= 75 ? 'good' : 'bad') : undefined} />
        <Stat label="Since joining" value={all ? `${all.percent}%` : '—'} tone={all ? (all.percent >= 75 ? 'good' : 'bad') : undefined} />
        <Stat label="Days absent" value={all ? String(all.total - all.present) : '—'} />
      </div>
      {v.attendance.length === 0 ? <div className="card mt-4"><EmptyState icon={CalendarCheck} title="No attendance yet" description="Not marked yet" /></div> : (
        [...months.entries()].map(([m, list]) => {
          const absent = list.filter((x) => !x.present).length;
          return (
            <Section key={m} title={monthLabel(m)} right={`${list.length - absent} of ${list.length} present`}>
              <ListCard>
                {list.map((r) => (
                  <div key={r.date} className="flex items-center px-5 py-2.5 text-sm">
                    <span className="flex-1">{formatDate(r.date, { weekday: true })}</span>
                    <Pill text={r.present ? 'Present' : onLeave(r.date) ? 'Absent · On leave' : 'Absent'} kind={r.present ? 'green' : onLeave(r.date) ? 'brand' : 'danger'} />
                  </div>
                ))}
              </ListCard>
            </Section>
          );
        })
      )}
    </div>
  );
}

/* ---------- Leave ---------- */

export const REASONS = [{ key: 'sick', label: 'Sick' }, { key: 'family', label: 'Family function' }, { key: 'travel', label: 'Travel' }, { key: 'other', label: 'Other' }];
export const STATUS: Record<LeaveItem['status'], { label: string; kind: 'brand' | 'green' | 'danger' | 'muted' }> = {
  pending: { label: 'Waiting', kind: 'brand' }, approved: { label: 'Approved', kind: 'green' }, declined: { label: 'Declined', kind: 'danger' }, cancelled: { label: 'Cancelled', kind: 'muted' },
};

export function FamilyLeave() {
  const v = useV();
  const toast = useToast();
  const { data, error, reload } = usePortalList<{ classTeacher?: string; leave?: LeaveItem[] }>('/api/app/leave');
  const [from, setFrom] = useState(v.today);
  const [to, setTo] = useState(v.today);
  const [reason, setReason] = useState('sick');
  const [detail, setDetail] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const att = useAttachPicker({ portal: true });
  if (!data) return <PortalState error={error} />;

  async function ask(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    if (to < from) return setErr('The last day can’t be before the first day.');
    if (reason === 'other' && !detail.trim()) return setErr('Write the reason.');
    if (att.uploading) return setErr('Wait for the files to finish uploading.');
    setBusy(true);
    try {
      await portalApi('/api/app/leave', { body: { action: 'ask', from, to, reason, detail: detail.trim(), fileIds: att.ids } });
      toast('Sent to the class teacher', 'success');
      setDetail('');
      att.clear();
      await reload();
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function cancel(id: string) {
    if (!window.confirm('Cancel this leave request?')) return;
    try {
      await portalApi('/api/app/leave', { body: { action: 'cancel', id } });
      toast('Cancelled', 'info');
      await reload();
    } catch (x) {
      toast((x as Error).message, 'error');
    }
  }
  const list = data.leave ?? [];
  return (
    <div>
      <h1 className="mb-1 font-display text-2xl font-extrabold">Leave</h1>
      <p className="mb-4 text-sm text-ink-muted">Ask {data.classTeacher ? `the class teacher (${data.classTeacher})` : 'the institute'} for leave. You’re told when it’s answered.</p>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <form className="card card-pad h-fit space-y-3" onSubmit={ask}>
          <div className="grid grid-cols-2 gap-3">
            <Field label="From"><input type="date" className="input" min={addDays(v.today, -7)} value={from} onChange={(e) => { setFrom(e.target.value); if (to < e.target.value) setTo(e.target.value); }} /></Field>
            <Field label="To"><input type="date" className="input" min={from} value={to} onChange={(e) => setTo(e.target.value)} /></Field>
          </div>
          <div>
            <span className="label">Reason</span>
            <div className="flex flex-wrap gap-2">
              {REASONS.map((r) => <button key={r.key} type="button" onClick={() => setReason(r.key)} className={`rounded-full border px-3 py-1.5 text-sm ${reason === r.key ? 'border-brand bg-brand text-white' : 'border-cream-line bg-white'}`}>{r.label}</button>)}
            </div>
          </div>
          <Field label={reason === 'other' ? 'Write the reason' : 'More details (optional)'}><textarea className="input min-h-[80px]" maxLength={500} value={detail} onChange={(e) => setDetail(e.target.value)} /></Field>
          {att.picker}
          {err && <p className="text-sm text-danger">{err}</p>}
          <button className="btn btn-primary w-full" disabled={busy}><CalendarX2 className="h-4 w-4" /> {busy ? 'Sending…' : 'Ask for leave'}</button>
        </form>
        <div className="space-y-2">
          {list.length === 0 ? <div className="card"><EmptyState icon={CalendarX2} title="No leave requests yet" /></div> : list.map((l) => (
            <div key={l.id} className="card card-pad">
              <div className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold">{l.from === l.to ? formatDate(l.from, { weekday: true }) : `${formatDate(l.from)} – ${formatDate(l.to)} · ${l.days} days`}</div>
                  <div className="text-[13px] text-ink-muted">{[REASONS.find((r) => r.key === l.reason)?.label ?? l.reason, l.detail].filter(Boolean).join(' · ')}</div>
                </div>
                <Pill text={STATUS[l.status].label} kind={STATUS[l.status].kind} />
              </div>
              <Attachments files={l.files} compact />
              {l.decidedBy && l.status !== 'pending' && <div className="mt-1 text-[13px] text-ink-muted">{STATUS[l.status].label} by {l.decidedBy}{l.decisionNote ? `: “${l.decisionNote}”` : ''}</div>}
              {l.status === 'pending' && <button type="button" className="btn btn-ghost btn-sm mt-2" onClick={() => cancel(l.id)}>Cancel request</button>}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ---------- Notices, gallery ---------- */

export function FamilyNotices() {
  const v = useV();
  return (
    <div>
      <h1 className="mb-4 font-display text-2xl font-extrabold">Notices</h1>
      {v.notices.length === 0 ? <div className="card"><EmptyState icon={Megaphone} title="No notices yet" /></div> : (
        <div className="space-y-3">
          {v.notices.map((n) => (
            <div key={n.id} className="card card-pad">
              <div className="font-semibold">{n.title}</div>
              {n.body && <p className="mt-1 whitespace-pre-line text-sm">{n.body}</p>}
              <Attachments files={n.files} />
              <div className="mt-2 text-[12px] text-ink-muted">{[n.by, ago(n.at)].filter(Boolean).join(' · ')}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function FamilyGallery() {
  const v = useV();
  return (
    <div>
      <h1 className="mb-4 font-display text-2xl font-extrabold">Class gallery</h1>
      {v.gallery.length === 0 ? <div className="card"><EmptyState icon={Images} title="No photos yet" /></div> : (
        <div className="space-y-3">
          {v.gallery.map((g) => (
            <div key={g.id} className="card card-pad">
              <div className="text-[12px] text-ink-muted">{[v.teacher?.name, ago(g.at)].filter(Boolean).join(' · ')}</div>
              {g.caption && <p className="mt-1 text-sm">{g.caption}</p>}
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {g.files.map((f) => f.mime.startsWith('video/') ? (
                  <video key={f.id} src={f.url} controls className="aspect-square w-full rounded-xl bg-ink object-cover" />
                ) : (
                  <a key={f.id} href={f.url} target="_blank" rel="noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={f.url} alt={f.name} className="aspect-square w-full rounded-xl object-cover" />
                  </a>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------- More ---------- */

export function FamilyMore() {
  const v = useV();
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <div>
        <Section title="Class">
          <ListCard>
            {v.batch ? <Row title={section(v)} sub={`${v.batch.weekdays.length ? `${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].filter((_, i) => v.batch!.weekdays.includes(i)).join(', ')} · ` : ''}${time12(v.batch.startTime)}–${time12(v.batch.endTime)}${v.batch.room ? ` · ${v.batch.room}` : ''}`} /> : <Row title="No class yet" sub="The institute will add the class soon" />}
            <Row href="/family/lessons" title="Lesson notes" />
            <Row href="/family/leave" title="Leave" />
            <Row href="/family/online" title="Online classes" />
            <Row href="/family/gallery" title="Class gallery" sub={v.gallery.length ? `${v.gallery.length} post${v.gallery.length === 1 ? '' : 's'} from the teacher` : undefined} />
            <Row href="/family/notifications" title="Notifications" />
            <Row href="/family/notices" title="Notices" sub={v.notices.length ? `${v.notices.length} in total` : undefined} />
          </ListCard>
        </Section>
        <Section title="Contact">
          <ListCard>
            {v.teacher && <Row title={`Teacher · ${v.teacher.name}`} sub={v.teacher.phone || v.teacher.designation} right={v.teacher.phone ? <a className="btn btn-ghost btn-sm" href={`tel:${v.teacher.phone}`}>Call</a> : undefined} />}
            <Row title={v.center?.name || v.institute.name} sub={[v.center?.phone, v.center?.email, v.center?.address].filter(Boolean).join(' · ')} right={v.center?.phone ? <a className="btn btn-ghost btn-sm" href={`tel:${v.center.phone}`}>Call</a> : undefined} />
          </ListCard>
        </Section>
      </div>
      <div>
        <ChildrenSection />
        <PasswordCard login={`${v.student.name}’s login (${v.student.code})`} path="/api/app/family/password" />
      </div>
    </div>
  );
}

/** Change this login's password (other phones and browsers are signed out; this one stays). */
export function PasswordCard({ login, path }: { login: string; path: string }) {
  const toast = useToast();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    if (next.length < 6) return setErr('The new password must be at least 6 characters.');
    if (next !== again) return setErr('The two new passwords don’t match.');
    setBusy(true);
    try {
      await portalApi(path, { body: { current, next } });
      toast('Password changed', 'success');
      setCurrent(''); setNext(''); setAgain('');
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function others() {
    if (!window.confirm('Sign out of every other phone and browser? This one stays signed in.')) return;
    try {
      const r = await portalApi<{ signedOut?: number }>('/api/app/auth/logout-others', { body: {} });
      toast(r.signedOut ? `Signed out of ${r.signedOut} other phone${r.signedOut === 1 ? '' : 's'}` : 'No other phones were signed in', 'success');
    } catch (x) {
      toast((x as Error).message, 'error');
    }
  }
  return (
    <Section title="Password & phones">
      <form className="card card-pad space-y-3" onSubmit={save}>
        <div className="flex items-center gap-2 text-sm text-ink-muted"><KeyRound className="h-4 w-4" /> {login}</div>
        <Field label="Current password"><input type="password" className="input" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} /></Field>
        <Field label="New password"><input type="password" className="input" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} /></Field>
        <Field label="New password again"><input type="password" className="input" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} /></Field>
        {err && <p className="text-sm text-danger">{err}</p>}
        <button className="btn btn-primary w-full" disabled={busy || !current || !next}>{busy ? 'Saving…' : 'Change password'}</button>
        <button type="button" className="btn btn-ghost w-full" onClick={others}>Sign out of all other phones</button>
      </form>
    </Section>
  );
}
