'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { BookOpen, Check, ChevronRight, LayoutGrid, LogIn, LogOut, Pencil, Plus, Ribbon, Sun, Trash2, Users, Video, X } from 'lucide-react';
import { useState } from 'react';
import { Attachments, useAttachPicker } from '@/components/app/Attachments';
import { EmptyState, Field } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';
import { ago } from '@/components/views/NoticesView';
import { formatDate } from '@/lib/format';
import { portalApi } from '@/lib/portalApi';
import { localClock, localNow } from '@/lib/region';
import { addDays, dayLabel, dueLabel, time12 } from './familyData';
import { Pill, Row, Stat, oPhase, oTitle, usePortalList, type OClass } from './FamilyPages';
import { ListCard, PortalShell, PortalState, Section } from './PortalShell';
import { BACK_DAYS, TeacherProvider, useTeacher, type Homework, type TBatch, type TeacherView, type TExam } from './teacherData';
import { words } from '@/lib/region';

/* ---------- Frame ---------- */

export function TeacherLayout({ children }: { children: React.ReactNode }) {
  return (
    <TeacherProvider>
      <TeacherFrame>{children}</TeacherFrame>
    </TeacherProvider>
  );
}

function TeacherFrame({ children }: { children: React.ReactNode }) {
  const { view, error } = useTeacher();
  if (!view) return <div className="mx-auto max-w-md p-6"><PortalState error={error} /></div>;
  const tabs = [
    { href: '/teach', label: 'Today', icon: Sun },
    { href: '/teach/students', label: 'Students', icon: Users },
    { href: '/teach/homework', label: view.words.homework, icon: BookOpen },
    { href: '/teach/marks', label: view.marksBatches.length ? words().marks : view.words.progress, icon: Ribbon },
    { href: '/teach/more', label: 'More', icon: LayoutGrid },
  ];
  return (
    <PortalShell institute={view.institute.name} who={`${view.teacher.name}${view.teacher.designation ? ` · ${view.teacher.designation}` : ''}`} tabs={tabs}>
      {children}
    </PortalShell>
  );
}

export const useTV = () => useTeacher().view as TeacherView;

/** Runs a change, reloads the teacher's data, and shows a message. */
export function useAct() {
  const toast = useToast();
  const { reload } = useTeacher();
  const [busy, setBusy] = useState(false);
  async function act(path: string, body: Record<string, unknown>, done: string) {
    setBusy(true);
    try {
      const r = await portalApi<Record<string, unknown>>(path, { body });
      await reload();
      if (done) toast(done, 'success');
      return r;
    } catch (e) {
      toast((e as Error).message, 'error');
      return null;
    } finally {
      setBusy(false);
    }
  }
  return { act, busy };
}

const whenClass = (b: TBatch) => `${time12(b.startTime)}–${time12(b.endTime)}${b.room ? ` · ${b.room}` : ''}`;

/* ---------- Today ---------- */

export function TeacherToday() {
  const v = useTV();
  const now = localNow().hhmm;
  const dueToday = v.homework.filter((h) => h.dueOn === v.today).length;
  const upcoming = v.events.filter((e) => e.date >= v.today).sort((a, b) => a.date.localeCompare(b.date));
  return (
    <div>
      <h1 className="font-display text-2xl font-extrabold">Hello, {v.teacher.name}</h1>
      <p className="mb-5 text-sm text-ink-muted">{formatDate(v.today, { weekday: true, year: true })}</p>
      <CheckIn />
      <TeacherOnlineToday />
      <Section title="Today’s classes" right={v.todays.length ? `${v.todays.length}` : undefined}>
        <ListCard>
          {v.todays.length === 0 ? <p className="px-5 py-4 text-sm text-ink-muted">No classes today.</p> : v.todays.map((b) => {
            const s = v.sessionOf(b.id, v.today);
            const n = v.roster(b.id).length;
            const started = b.startTime <= now;
            return (
              <Row
                key={b.id}
                href={`/teach/attendance/${b.id}`}
                title={v.batchLabel(b)}
                sub={`${whenClass(b)} · ${n} student${n === 1 ? '' : 's'}`}
                right={s ? <Pill text={`Marked · ${n - s.absentIds.length}/${n}`} kind="green" /> : <Pill text={started ? 'Take attendance' : 'Not started'} kind={started ? 'brand' : 'muted'} />}
              />
            );
          })}
        </ListCard>
      </Section>
      {v.missed.length > 0 && (
        <Section title="Not marked yet" right={`last ${BACK_DAYS} days`}>
          <ListCard>
            {v.missed.map((m) => <Row key={`${m.batch.id}${m.date}`} href={`/teach/attendance/${m.batch.id}?date=${m.date}`} title={v.batchLabel(m.batch)} sub={dayLabel(m.date, v.today)} right={<Pill text="Mark now" kind="danger" />} />)}
          </ListCard>
        </Section>
      )}
      <div className="mt-6 grid grid-cols-2 gap-3">
        <Stat label={`${v.words.homework} due today`} value={String(dueToday)} href="/teach/homework" />
        <Stat label="Students" value={String(v.students.length)} sub={`${v.batches.length} class${v.batches.length === 1 ? '' : 'es'}`} href="/teach/students" />
      </div>
      {upcoming[0] && (
        <Section title="Coming up">
          <ListCard>{upcoming.slice(0, 3).map((e) => <Row key={e.id} title={e.title} sub={`${dayLabel(e.date, v.today)}${e.place ? ` · ${e.place}` : ''} · ${e.studentIds.filter((id) => v.byId.student.has(id)).length} of your students`} />)}</ListCard>
        </Section>
      )}
      {v.notices[0] && (
        <Section title="Latest from the Admin">
          <Link href="/teach/notices" className="card card-pad block hover:border-brand/40">
            <div className="text-sm font-semibold">{v.notices[0].title}</div>
            {v.notices[0].body && <p className="mt-1 line-clamp-2 text-[13px] text-ink-muted">{v.notices[0].body}</p>}
            <div className="mt-1 text-[12px] text-ink-muted">{ago(v.notices[0].at)}</div>
          </Link>
        </Section>
      )}
    </div>
  );
}

function CheckIn() {
  const v = useTV();
  const { act, busy } = useAct();
  const day = v.work?.days.find((d) => d.day === v.today);
  return (
    <div className="card card-pad mb-3 flex flex-wrap items-center gap-3">
      <div className="min-w-0 flex-1">
        <div className="text-[12px] font-semibold uppercase tracking-wide text-ink-muted">My attendance today</div>
        <div className="text-sm font-semibold">{day?.inAt ? `Checked in at ${localClock(day.inAt)}${day.outAt ? ` · out at ${localClock(day.outAt)}` : ''}` : 'Not checked in yet'}</div>
      </div>
      {!day?.inAt ? (
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => act('/api/app/teacher/checkin', { action: 'in' }, 'Checked in')}><LogIn className="h-4 w-4" /> Check in</button>
      ) : !day.outAt ? (
        <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => act('/api/app/teacher/checkin', { action: 'out' }, 'Checked out')}><LogOut className="h-4 w-4" /> Check out</button>
      ) : <Pill text="Done for today" kind="green" />}
    </div>
  );
}

function TeacherOnlineToday() {
  const v = useTV();
  const { data } = usePortalList<{ classes: (OClass & { mine?: boolean })[] }>('/api/app/online-classes');
  const today = (data?.classes ?? []).filter((c) => c.date === v.today && c.status === 'scheduled' && oPhase(c) !== 'done');
  if (!today.length) return null;
  return (
    <div className="mb-3 space-y-2">
      {today.map((c) => {
        const p = oPhase(c);
        return (
          <div key={c.id} className={p === 'live' || p === 'soon' ? 'rounded-2xl bg-brand p-4 text-white' : 'card card-pad'}>
            <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wide"><Video className="h-4 w-4" /> {p === 'live' ? 'Your online class is on' : p === 'soon' ? 'Online class starting soon' : `Online class today at ${time12(c.start)}`}</div>
            <div className="mt-1 font-semibold">{oTitle(c)}</div>
            {(p === 'live' || p === 'soon') && c.link && <a href={c.link} target="_blank" rel="noreferrer" className="mt-2 inline-block rounded-full bg-white px-5 py-2 text-sm font-bold text-brand">Start / join</a>}
          </div>
        );
      })}
    </div>
  );
}

/* ---------- Attendance ---------- */

export function TeacherAttendance({ batchId }: { batchId: string }) {
  const v = useTV();
  const params = useSearchParams();
  const { act, busy } = useAct();
  const earliest = addDays(v.today, -BACK_DAYS);
  const asked = params.get('date') ?? v.today;
  const [date, setDate] = useState(asked < earliest || asked > v.today ? v.today : asked);
  const [absent, setAbsent] = useState<Record<string, string[]>>({});
  const b = v.byId.batch.get(batchId);
  if (!b) return <div className="card card-pad text-sm text-ink-muted">Class not found. <Link className="text-brand underline" href="/teach">Back</Link></div>;
  if (!v.isClassTeacher(b.id)) return <div className="card card-pad text-sm text-ink-muted">Marked by the class teacher</div>;
  const roster = v.roster(b.id, date);
  const saved = v.sessionOf(b.id, date);
  const cur = absent[date] ?? saved?.absentIds ?? [];
  const toggle = (id: string) => setAbsent((m) => ({ ...m, [date]: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id] }));
  return (
    <div className="max-w-2xl">
      <Link href="/teach" className="mb-3 inline-block text-sm text-ink-muted hover:text-ink">← Today</Link>
      <h1 className="font-display text-2xl font-extrabold">{v.batchLabel(b)}</h1>
      <p className="text-sm text-ink-muted">{whenClass(b)}</p>
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <Field label="Day">
          <select className="select" value={date} onChange={(e) => setDate(e.target.value)}>
            {Array.from({ length: BACK_DAYS + 1 }, (_, i) => addDays(v.today, -i)).map((d) => <option key={d} value={d}>{dayLabel(d, v.today)}{v.runsOn(b, d) ? '' : ' (no class)'}{v.sessionOf(b.id, d) ? ' · marked' : ''}</option>)}
          </select>
        </Field>
        <div className="flex gap-2 pb-0.5">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAbsent((m) => ({ ...m, [date]: [] }))}>All present</button>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-3">
        <Stat label="Present" value={String(roster.length - cur.length)} tone="good" />
        <Stat label="Absent" value={String(cur.length)} tone={cur.length ? 'bad' : undefined} />
        <Stat label="Students" value={String(roster.length)} />
      </div>
      <div className="card mt-3 divide-y divide-cream-line overflow-hidden">
        {roster.length === 0 ? <EmptyState icon={Users} title="No students in this class" /> : roster.map((s) => {
          const off = cur.includes(s.id);
          return (
            <button key={s.id} type="button" onClick={() => toggle(s.id)} className="flex w-full items-center gap-3 px-5 py-2.5 text-left hover:bg-cream-soft">
              <span className={`grid h-8 w-8 place-items-center rounded-full text-sm font-bold ${off ? 'bg-danger/10 text-danger' : 'bg-green/10 text-green'}`}>{s.name[0]}</span>
              <span className="flex-1 text-sm font-medium">{s.name}<span className="ml-2 text-[12px] text-ink-muted">{s.rollNumber ? `Roll ${s.rollNumber}` : s.code}</span></span>
              <Pill text={off ? 'Absent' : 'Present'} kind={off ? 'danger' : 'green'} />
            </button>
          );
        })}
      </div>
      {roster.length > 0 && (
        <button type="button" className="btn btn-primary mt-3 w-full" disabled={busy} onClick={() => act('/api/app/teacher/attendance', { batchId: b.id, date, absentIds: cur }, cur.length ? `Saved. Parents of ${cur.length} absent student${cur.length === 1 ? '' : 's'} are told.` : 'Saved. Everyone present.')}>
          <Check className="h-4 w-4" /> {saved ? 'Update attendance' : 'Save attendance'}
        </button>
      )}
      <p className="mt-2 text-center text-[13px] text-ink-muted">Tap a name to mark absent. You can change the last {BACK_DAYS} days.</p>
    </div>
  );
}

/* ---------- Students ---------- */

export function TeacherStudents() {
  const v = useTV();
  const [batch, setBatch] = useState(v.batches[0]?.id ?? '');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const n = q.trim().toLowerCase();
  const list = v.roster(batch).filter((s) => !n || `${s.name} ${s.code} ${s.parentName}`.toLowerCase().includes(n));
  return (
    <div>
      <h1 className="mb-4 font-display text-2xl font-extrabold">Students</h1>
      <div className="mb-3 flex flex-wrap gap-2">
        {v.batches.map((b) => <button key={b.id} type="button" onClick={() => setBatch(b.id)} className={`rounded-full border px-3.5 py-1.5 text-sm font-medium ${batch === b.id ? 'border-brand bg-brand text-white' : 'border-cream-line bg-white'}`}>{v.batchLabel(b)}</button>)}
      </div>
      <input className="input mb-3" placeholder="Search by name, ID or parent" value={q} onChange={(e) => setQ(e.target.value)} />
      <ListCard>
        {list.length === 0 ? <EmptyState icon={Users} title="No students" /> : list.map((s) => {
          const a = v.attendancePercent(s);
          const p = v.progressOf(s);
          const isOpen = open === s.id;
          return (
            <div key={s.id}>
              <button type="button" onClick={() => setOpen(isOpen ? null : s.id)} className="flex w-full items-center gap-3 px-5 py-3 text-left hover:bg-cream-soft">
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold">{s.name}</div>
                  <div className="truncate text-[13px] text-ink-muted">{[s.code, p ? (p.finished ? 'All levels done' : `${p.current?.name ?? ''} · ${p.done}/${p.total}`) : ''].filter(Boolean).join(' · ')}</div>
                </div>
                {a && <span className={`num text-sm font-semibold ${a.percent >= 75 ? 'text-green' : 'text-danger'}`}>{a.percent}%</span>}
                <ChevronRight className={`h-4 w-4 text-ink-muted transition ${isOpen ? 'rotate-90' : ''}`} />
              </button>
              {isOpen && (
                <div className="space-y-1 bg-cream-soft/60 px-5 py-3 text-sm">
                  <div>Parent: <b>{s.parentName || '—'}</b>{s.parentPhone && <> · <a className="text-brand underline" href={`tel:${s.parentPhone}`}>{s.parentPhone}</a> · <a className="text-brand underline" href={`https://wa.me/${s.parentPhone.replace(/\D/g, '')}`} target="_blank" rel="noreferrer">WhatsApp</a></>}</div>
                  <div>Attendance (30 days): <b>{a ? `${a.present} of ${a.total} · ${a.percent}%` : 'not marked yet'}</b></div>
                  {s.joinedOn && <div>Joined: {formatDate(s.joinedOn, { year: true })}</div>}
                </div>
              )}
            </div>
          );
        })}
      </ListCard>
    </div>
  );
}

/* ---------- Homework ---------- */

export function TeacherHomework() {
  const v = useTV();
  const [editing, setEditing] = useState<Homework | 'new' | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const due = v.homework.filter((h) => h.dueOn >= v.today).sort((a, b) => a.dueOn.localeCompare(b.dueOn));
  const past = v.homework.filter((h) => h.dueOn < v.today).sort((a, b) => b.dueOn.localeCompare(a.dueOn));
  const item = (h: Homework) => <HomeworkItem key={h.id} h={h} open={open === h.id} onOpen={() => setOpen(open === h.id ? null : h.id)} onEdit={() => setEditing(h)} />;
  return (
    <div>
      <div className="mb-4 flex items-center gap-3">
        <h1 className="flex-1 font-display text-2xl font-extrabold">{v.words.homework}</h1>
        <button type="button" className="btn btn-primary" onClick={() => setEditing('new')}><Plus className="h-4 w-4" /> Give {v.words.homework.toLowerCase()}</button>
      </div>
      {editing && <HomeworkForm key={editing === 'new' ? 'new' : editing.id} h={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
      <Section title="Due"><div className="space-y-2">{due.length ? due.map(item) : <div className="card"><EmptyState icon={BookOpen} title={`No ${v.words.homework.toLowerCase()} due`} /></div>}</div></Section>
      {past.length > 0 && <Section title="Past"><div className="space-y-2">{past.slice(0, 30).map(item)}</div></Section>}
    </div>
  );
}

function HomeworkItem({ h, open, onOpen, onEdit }: { h: Homework; open: boolean; onOpen: () => void; onEdit: () => void }) {
  const v = useTV();
  const { act, busy } = useAct();
  const b = v.byId.batch.get(h.batchId);
  const roster = v.roster(h.batchId);
  const [done, setDone] = useState<string[] | null>(null);
  const cur = done ?? h.doneIds;
  const subject = h.subjectId ? v.byId.subject.get(h.subjectId)?.name : '';
  return (
    <div className="card overflow-hidden">
      <button type="button" onClick={onOpen} className="flex w-full items-center gap-3 px-5 py-3 text-left hover:bg-cream-soft">
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold">{h.title}</div>
          <div className="truncate text-[13px] text-ink-muted">{[b ? v.batchLabel(b) : '', subject, dueLabel(h.dueOn, v.today), h.files.length ? '📎' : ''].filter(Boolean).join(' · ')}</div>
        </div>
        <span className="text-[13px] text-ink-muted">{h.doneIds.length}/{roster.length} done</span>
        <ChevronRight className={`h-4 w-4 text-ink-muted transition ${open ? 'rotate-90' : ''}`} />
      </button>
      {open && (
        <div className="border-t border-cream-line px-5 py-3">
          {h.body && <p className="whitespace-pre-line text-sm">{h.body}</p>}
          <Attachments files={h.files} compact />
          <div className="mt-3 text-[12px] font-semibold uppercase tracking-wide text-ink-muted">Who finished it</div>
          <div className="mt-1 flex flex-wrap gap-2">
            {roster.map((s) => {
              const on = cur.includes(s.id);
              return <button key={s.id} type="button" onClick={() => setDone(on ? cur.filter((x) => x !== s.id) : [...cur, s.id])} className={`rounded-full border px-3 py-1 text-[13px] ${on ? 'border-green bg-green text-white' : 'border-cream-line bg-white'}`}>{on && '✓ '}{s.name}</button>;
            })}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary btn-sm" disabled={busy || !done} onClick={async () => { if (await act('/api/app/teacher/homework', { action: 'done', id: h.id, doneIds: cur }, 'Saved')) setDone(null); }}><Check className="h-4 w-4" /> Save who finished</button>
            {h.mine !== false && <button type="button" className="btn btn-ghost btn-sm" onClick={onEdit}><Pencil className="h-4 w-4" /> Edit</button>}
            {h.mine !== false && <button type="button" className="btn btn-ghost btn-sm text-danger" disabled={busy} onClick={() => { if (window.confirm('Delete this?')) act('/api/app/teacher/homework', { action: 'delete', id: h.id }, 'Deleted'); }}><Trash2 className="h-4 w-4" /> Delete</button>}
          </div>
        </div>
      )}
    </div>
  );
}

/** Subjects the teacher can pick for a class: their own subjects there, else the class's subjects. */
export function subjectChoices(v: TeacherView, batchId: string) {
  const b = v.byId.batch.get(batchId);
  const mine = v.subjectsIn(batchId);
  const ids = mine.length ? mine : b?.subjectIds ?? [];
  return ids.map((id) => ({ id, name: v.byId.subject.get(id)?.name ?? '' })).filter((x) => x.name);
}

function HomeworkForm({ h, onClose }: { h?: Homework; onClose: () => void }) {
  const v = useTV();
  const { act, busy } = useAct();
  const [batchId, setBatchId] = useState(h?.batchId ?? v.batches[0]?.id ?? '');
  const subs = subjectChoices(v, batchId);
  const [subjectId, setSubjectId] = useState(h?.subjectId ?? '');
  const [title, setTitle] = useState(h?.title ?? '');
  const [body, setBody] = useState(h?.body ?? '');
  const [dueOn, setDueOn] = useState(h?.dueOn ?? addDays(v.today, 1));
  const [keep, setKeep] = useState(h?.files ?? []);
  const att = useAttachPicker({ portal: true });
  const [err, setErr] = useState('');
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    if (!title.trim()) return setErr('Give it a title.');
    if (att.uploading) return setErr('Wait for the files to finish uploading.');
    const fileIds = [...keep.map((f) => f.id), ...att.ids];
    const r = h
      ? await act('/api/app/teacher/homework', { action: 'update', id: h.id, title: title.trim(), body: body.trim(), dueOn, fileIds }, 'Saved')
      : await act('/api/app/teacher/homework', { action: 'create', batchId, subjectId: subjectId || subs[0]?.id || '', title: title.trim(), body: body.trim(), dueOn, fileIds }, 'Sent. Parents are told.');
    if (r) onClose();
  }
  return (
    <form className="card card-pad mb-5 space-y-3" onSubmit={save}>
      <div className="flex items-center"><h2 className="h2 flex-1">{h ? 'Edit' : `Give ${v.words.homework.toLowerCase()}`}</h2><button type="button" className="icon-btn" aria-label="Close" onClick={onClose}><X className="h-4 w-4" /></button></div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Class">
          <select className="select" value={batchId} disabled={!!h} onChange={(e) => { setBatchId(e.target.value); setSubjectId(''); }}>{v.batches.map((b) => <option key={b.id} value={b.id}>{v.batchLabel(b)}</option>)}</select>
        </Field>
        {subs.length > 1 && !h && (
          <Field label="Subject"><select className="select" value={subjectId || subs[0].id} onChange={(e) => setSubjectId(e.target.value)}>{subs.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
        )}
        <Field label="Due on"><input type="date" className="input" min={v.today} value={dueOn} onChange={(e) => setDueOn(e.target.value)} /></Field>
      </div>
      <Field label="Title"><input className="input" maxLength={140} placeholder={v.words.homework.toLowerCase() === 'homework' ? 'e.g. Revise chapter 3' : 'e.g. Practise for 15 minutes daily'} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
      <Field label="Details (optional)"><textarea className="input min-h-[90px]" maxLength={4000} value={body} onChange={(e) => setBody(e.target.value)} /></Field>
      {keep.length > 0 && (
        <div className="flex flex-wrap gap-2">{keep.map((f) => <span key={f.id} className="inline-flex items-center gap-1 rounded-xl border border-cream-line px-2.5 py-1 text-[13px]">{f.name}<button type="button" aria-label="Remove" onClick={() => setKeep(keep.filter((x) => x.id !== f.id))}><X className="h-3.5 w-3.5" /></button></span>)}</div>
      )}
      {att.picker}
      {err && <p className="text-sm text-danger">{err}</p>}
      <button className="btn btn-primary" disabled={busy}><Check className="h-4 w-4" /> {busy ? 'Saving…' : h ? 'Save' : 'Send to parents'}</button>
    </form>
  );
}

/* ---------- Marks / progress ---------- */

export function TeacherMarks() {
  const v = useTV();
  const exams = [...v.exams].filter((e) => v.examBatches(e).some((b) => v.activity(b.id).marks)).sort((a, b) => b.date.localeCompare(a.date));
  return (
    <div>
      {v.marksBatches.length > 0 && (
        <>
          <h1 className="mb-1 font-display text-2xl font-extrabold">{words().marks}</h1>
          <div className="mb-4 flex flex-wrap gap-2">
            <Link href="/teach/exam-new" className="btn btn-primary btn-sm"><Plus className="h-4 w-4" /> New exam</Link>
            {v.school && v.classBatches.length > 0 && <Link href="/teach/term-results" className="btn btn-ghost btn-sm">Publish results</Link>}
          </div>
          <ListCard>
            {exams.length === 0 ? <EmptyState icon={Ribbon} title="No exams yet" /> : exams.map((e) => {
              const students = v.examBatches(e).flatMap((b) => v.roster(b.id, e.date < v.today ? e.date : v.today));
              const tag = v.examTag(e.id)?.label;
              const done = students.filter((s) => { const m = v.markOf(e.id, s.id); return m && (m.absent || m.marks != null); }).length;
              return <Row key={e.id} href={`/teach/marks/${e.id}`} title={e.name} sub={[tag, v.byId.subject.get(e.subjectId)?.name, formatDate(e.date, { year: true }), `out of ${e.maxMarks}`].filter(Boolean).join(' · ')} right={<Pill text={`${done}/${students.length}`} kind={done >= students.length && students.length ? 'green' : 'brand'} />} />;
            })}
          </ListCard>
        </>
      )}
      {v.levelBatches.length > 0 && <LevelsBoard />}
    </div>
  );
}

export function TeacherExamMarks({ examId }: { examId: string }) {
  const v = useTV();
  const e = v.exams.find((x) => x.id === examId);
  if (!e) return <div className="card card-pad text-sm text-ink-muted">Exam not found. <Link className="text-brand underline" href="/teach/marks">Back</Link></div>;
  return (
    <div className="max-w-2xl">
      <Link href="/teach/marks" className="mb-3 inline-block text-sm text-ink-muted hover:text-ink">← Marks</Link>
      <h1 className="font-display text-2xl font-extrabold">{e.name}</h1>
      <p className="mb-4 text-sm text-ink-muted">{[v.byId.subject.get(e.subjectId)?.name, formatDate(e.date, { year: true }), `out of ${e.maxMarks}`].filter(Boolean).join(' · ')}</p>
      {v.examBatches(e).map((b) => <MarksSheet key={b.id} e={e} b={b} />)}
    </div>
  );
}

function MarksSheet({ e, b }: { e: TExam; b: TBatch }) {
  const v = useTV();
  const { act, busy } = useAct();
  const roster = v.roster(b.id, e.date < v.today ? e.date : v.today);
  const can = v.canEditMarks(e.id, b.id);
  const [vals, setVals] = useState<Record<string, { marks: string; absent: boolean }>>(() =>
    Object.fromEntries(roster.map((s) => { const m = v.markOf(e.id, s.id); return [s.id, { marks: m?.marks != null ? String(m.marks) : '', absent: !!m?.absent }]; })),
  );
  const bad = roster.filter((s) => { const x = vals[s.id]; return x && !x.absent && x.marks !== '' && (Number(x.marks) < 0 || Number(x.marks) > e.maxMarks); });
  return (
    <Section title={v.batchLabel(b)} right={can ? undefined : 'View only'}>
      <div className="card divide-y divide-cream-line overflow-hidden">
        {roster.map((s) => {
          const x = vals[s.id] ?? { marks: '', absent: false };
          return (
            <div key={s.id} className="flex items-center gap-3 px-5 py-2">
              <span className="flex-1 text-sm">{s.name}</span>
              <label className="flex items-center gap-1 text-[13px] text-ink-muted"><input type="checkbox" className="accent-brand" disabled={!can} checked={x.absent} onChange={(ev) => setVals((m) => ({ ...m, [s.id]: { ...x, absent: ev.target.checked } }))} /> Absent</label>
              <input className={`input w-20 text-right ${bad.includes(s) ? 'border-danger' : ''}`} inputMode="decimal" disabled={!can || x.absent} value={x.absent ? '' : x.marks} onChange={(ev) => setVals((m) => ({ ...m, [s.id]: { ...x, marks: ev.target.value.replace(/[^\d.]/g, '').slice(0, 6) } }))} />
              <span className="w-10 text-[13px] text-ink-muted">/{e.maxMarks}</span>
            </div>
          );
        })}
      </div>
      {can && roster.length > 0 && (
        <button
          type="button"
          className="btn btn-primary mt-2 w-full"
          disabled={busy || bad.length > 0}
          onClick={() => act('/api/app/teacher/marks', { examId: e.id, batchId: b.id, entries: roster.map((s) => { const x = vals[s.id]; return { studentId: s.id, absent: !!x?.absent, marks: x && !x.absent && x.marks !== '' ? Number(x.marks) : null }; }) }, 'Marks saved')}
        >
          <Check className="h-4 w-4" /> Save marks
        </button>
      )}
      {bad.length > 0 && <p className="mt-1 text-sm text-danger">Marks must be between 0 and {e.maxMarks}.</p>}
    </Section>
  );
}

function LevelsBoard() {
  const v = useTV();
  const { act, busy } = useAct();
  const [batch, setBatch] = useState(v.levelBatches[0]?.id ?? '');
  const [open, setOpen] = useState<string | null>(null);
  const [ticks, setTicks] = useState<Record<string, string[]>>({});
  const a = v.activity(batch);
  return (
    <div className={v.marksBatches.length ? 'mt-8' : ''}>
      <h1 className="mb-1 font-display text-2xl font-extrabold">{a.progress}</h1>
      {v.levelBatches.length > 1 && (
        <div className="mb-3 flex flex-wrap gap-2">{v.levelBatches.map((b) => <button key={b.id} type="button" onClick={() => setBatch(b.id)} className={`rounded-full border px-3.5 py-1.5 text-sm font-medium ${batch === b.id ? 'border-brand bg-brand text-white' : 'border-cream-line bg-white'}`}>{v.batchLabel(b)}</button>)}</div>
      )}
      <ListCard>
        {v.roster(batch).map((s) => {
          const p = v.progressOf(s);
          if (!p) return null;
          const done = ticks[s.id] ?? p.skillsDone;
          const isOpen = open === s.id;
          return (
            <div key={s.id} className="px-5 py-3">
              <button type="button" className="flex w-full items-center gap-3 text-left" onClick={() => setOpen(isOpen ? null : s.id)}>
                <div className="min-w-0 flex-1"><div className="text-sm font-semibold">{s.name}</div><div className="text-[13px] text-ink-muted">{p.finished ? `All ${a.level.toLowerCase()}s complete` : `${p.current?.name ?? 'No levels set'} · ${done.length}/${p.total} skills`}</div></div>
                <ChevronRight className={`h-4 w-4 text-ink-muted transition ${isOpen ? 'rotate-90' : ''}`} />
              </button>
              {isOpen && !p.finished && p.current && (
                <div className="mt-3 space-y-1.5">
                  {p.current.skills.map((k) => {
                    const on = done.includes(k.id);
                    return <label key={k.id} className="flex cursor-pointer items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-brand" checked={on} onChange={() => setTicks((m) => ({ ...m, [s.id]: on ? done.filter((y) => y !== k.id) : [...done, k.id] }))} />{k.name}</label>;
                  })}
                  <div className="flex gap-2 pt-2">
                    <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => act('/api/app/teacher/progress', { studentId: s.id, skillsDone: done }, 'Saved')}>Save</button>
                    <button type="button" className="btn btn-primary btn-sm" disabled={busy || done.length < p.total} onClick={async () => { if (await act('/api/app/teacher/progress', { studentId: s.id, skillsDone: done, complete: true }, `${p.current?.name} complete. The parent gets a certificate.`)) setTicks((m) => ({ ...m, [s.id]: [] })); }}>Complete {a.level.toLowerCase()}</button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </ListCard>
    </div>
  );
}

