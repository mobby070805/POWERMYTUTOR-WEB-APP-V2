'use client';

import { CalendarX2, Check, Images, Megaphone, NotebookPen, Plus, Printer, Trash2, Video, X } from 'lucide-react';
import { useState } from 'react';
import { Attachments, useAttachPicker, type AppFile } from '@/components/app/Attachments';
import { EmptyState, Field } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';
import { ago } from '@/components/views/NoticesView';
import { payslipHtml, printHtml } from '@/lib/docs';
import { formatDate } from '@/lib/format';
import { portalApi } from '@/lib/portalApi';
import { formatMoney, localClock } from '@/lib/region';
import { addDays, dayLabel, monthLabel, time12 } from './familyData';
import { PasswordCard, Pill, REASONS, Row, STATUS, Stat, oPhase, oTitle, usePortalList, type OClass } from './FamilyPages';
import { ListCard, PortalState, Section } from './PortalShell';
import { subjectChoices, useAct, useTV } from './TeacherPages';

/* ---------- More ---------- */

export function TeacherMore() {
  const v = useTV();
  const classBatches = v.classBatches;
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <div>
        <Section title="My classes">
          <ListCard>
            {v.batches.map((b) => <Row key={b.id} title={v.batchLabel(b)} sub={`${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].filter((_, i) => b.weekdays.includes(i)).join(', ')} · ${time12(b.startTime)}–${time12(b.endTime)} · ${v.roster(b.id).length} students`} />)}
          </ListCard>
        </Section>
        <Section title="Class work">
          <ListCard>
            {classBatches.length > 0 && <Row href="/teach/class-notices" title="Notice to parents" />}
            <Row href="/teach/lessons" title="Lesson notes" />
            {v.school && classBatches.length > 0 && <Row href="/teach/term-results" title="Term results" />}
            {v.school && v.school.peBatchIds.length > 0 && <Row href="/teach/pe-grades" title="PE grades" />}
            {v.school && <Row href="/teach/teams" title="My sports teams" />}
            <Row href="/teach/leave" title="Leave" />
            <Row href="/teach/online" title="Online classes" />
            <Row href="/teach/gallery" title="Class gallery" />
          </ListCard>
        </Section>
        <Section title="From the Admin">
          <ListCard>
            <Row href="/teach/notifications" title="Notifications" />
            <Row href="/teach/notices" title="Notices" />
          </ListCard>
        </Section>
      </div>
      <div>
        <Section title="Me">
          <ListCard>
            <Row href="/teach/work" title="My attendance & salary" />
            {v.centers[0]?.phone && <Row title="Contact Admin" sub={`${v.centers[0].name} · ${v.centers[0].phone}`} right={<a className="btn btn-ghost btn-sm" href={`tel:${v.centers[0].phone}`}>Call</a>} />}
          </ListCard>
        </Section>
        <PasswordCard login={`You sign in with ${v.login}`} path="/api/app/teacher/password" />
      </div>
    </div>
  );
}

/* ---------- Notices from the Admin ---------- */

export function TeacherNotices() {
  const v = useTV();
  return (
    <div>
      <h1 className="mb-4 font-display text-2xl font-extrabold">Notices from the Admin</h1>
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

/* ---------- Class teacher's notice to parents ---------- */

export function TeacherClassNotices() {
  const v = useTV();
  const { act, busy } = useAct();
  const [batchId, setBatchId] = useState(v.classBatches[0]?.id ?? '');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const att = useAttachPicker({ portal: true });
  const [err, setErr] = useState('');
  async function post(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    if (!title.trim()) return setErr('Give the notice a title.');
    if (att.uploading) return setErr('Wait for the files to finish uploading.');
    if (await act('/api/app/teacher/notices', { action: 'post', batchId, title: title.trim(), body: body.trim(), fileIds: att.ids }, 'Sent to the parents')) {
      setTitle(''); setBody(''); att.clear();
    }
  }
  if (!v.classBatches.length) return <div className="card card-pad text-sm text-ink-muted">Only a class teacher can send notices to parents.</div>;
  const sent = v.sentNotices ?? [];
  return (
    <div>
      <h1 className="mb-1 font-display text-2xl font-extrabold">Notice to parents</h1>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <form className="card card-pad h-fit space-y-3" onSubmit={post}>
          <Field label="Class"><select className="select" value={batchId} onChange={(e) => setBatchId(e.target.value)}>{v.classBatches.map((b) => <option key={b.id} value={b.id}>{v.batchLabel(b)}</option>)}</select></Field>
          <Field label="Title"><input className="input" maxLength={120} placeholder="e.g. Bring your kit on Friday" value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
          <Field label="Message (optional)"><textarea className="input min-h-[90px]" maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} /></Field>
          {att.picker}
          {err && <p className="text-sm text-danger">{err}</p>}
          <button className="btn btn-primary w-full" disabled={busy}><Megaphone className="h-4 w-4" /> {busy ? 'Sending…' : 'Send'}</button>
        </form>
        <div className="space-y-2">
          {sent.length === 0 ? <div className="card"><EmptyState icon={Megaphone} title="No notices sent yet" /></div> : sent.map((n) => (
            <div key={n.id} className="card card-pad">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1"><div className="font-semibold">{n.title}</div><div className="text-[12px] text-ink-muted">{[v.byId.batch.get(n.batchId) ? v.batchLabel(v.byId.batch.get(n.batchId)!) : '', ago(n.at)].filter(Boolean).join(' · ')}</div></div>
                <button type="button" className="icon-btn text-danger" aria-label="Delete notice" disabled={busy} onClick={() => { if (window.confirm('Delete this notice?')) act('/api/app/teacher/notices', { action: 'delete', id: n.id }, 'Deleted'); }}><Trash2 className="h-4 w-4" /></button>
              </div>
              {n.body && <p className="mt-1 whitespace-pre-line text-sm">{n.body}</p>}
              <Attachments files={n.files} compact />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ---------- Lesson notes ---------- */

interface TNote { id: string; batchId: string; subjectId: string; subject: string; teacher: string; date: string; body: string; files: AppFile[]; mine: boolean; at: string }

export function TeacherLessons() {
  const v = useTV();
  const toast = useToast();
  const { data, error, reload } = usePortalList<{ today: string; editDays: number; notes: TNote[] }>('/api/app/lesson-notes');
  const [batchId, setBatchId] = useState(v.batches[0]?.id ?? '');
  const [date, setDate] = useState(v.today);
  const [subjectId, setSubjectId] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const att = useAttachPicker({ portal: true });
  if (!data) return <PortalState error={error} />;
  const subs = subjectChoices(v, batchId);
  async function call(payload: Record<string, unknown>, done: string) {
    setBusy(true);
    try {
      await portalApi('/api/app/lesson-notes', { body: payload });
      toast(done, 'success');
      await reload();
      return true;
    } catch (x) {
      setErr((x as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    if (!body.trim()) return setErr('Write what you taught.');
    if (att.uploading) return setErr('Wait for the files to finish uploading.');
    if (await call({ action: 'save', batchId, date, subjectId: subjectId || subs[0]?.id || '', body: body.trim(), fileIds: att.ids }, 'Saved. Parents can see it.')) { setBody(''); att.clear(); }
  }
  return (
    <div>
      <h1 className="mb-1 font-display text-2xl font-extrabold">Lesson notes</h1>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <form className="card card-pad h-fit space-y-3" onSubmit={save}>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Class"><select className="select" value={batchId} onChange={(e) => { setBatchId(e.target.value); setSubjectId(''); }}>{v.batches.map((b) => <option key={b.id} value={b.id}>{v.batchLabel(b)}</option>)}</select></Field>
            <Field label="Day"><input type="date" className="input" min={addDays(v.today, -data.editDays)} max={v.today} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          </div>
          {subs.length > 1 && <Field label="Subject"><select className="select" value={subjectId || subs[0].id} onChange={(e) => setSubjectId(e.target.value)}>{subs.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>}
          <Field label="What was taught"><textarea className="input min-h-[110px]" maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} /></Field>
          {att.picker}
          {err && <p className="text-sm text-danger">{err}</p>}
          <button className="btn btn-primary w-full" disabled={busy}><NotebookPen className="h-4 w-4" /> {busy ? 'Saving…' : 'Save note'}</button>
        </form>
        <div className="space-y-2">
          {data.notes.length === 0 ? <div className="card"><EmptyState icon={NotebookPen} title="No notes yet" /></div> : data.notes.map((n) => (
            <div key={n.id} className="card card-pad">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1 text-[13px] font-semibold text-brand">{formatDate(n.date, { weekday: true })} · {v.byId.batch.get(n.batchId) ? v.batchLabel(v.byId.batch.get(n.batchId)!) : ''}{n.subject ? ` · ${n.subject}` : ''}</div>
                {n.mine && <button type="button" className="icon-btn text-danger" aria-label="Delete note" disabled={busy} onClick={() => { if (window.confirm('Delete this lesson note?')) call({ action: 'delete', id: n.id }, 'Deleted'); }}><Trash2 className="h-4 w-4" /></button>}
              </div>
              <p className="mt-1 whitespace-pre-line text-sm">{n.body}</p>
              <Attachments files={n.files} compact />
              {!n.mine && <div className="mt-1 text-[12px] text-ink-muted">{n.teacher}</div>}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ---------- Leave ---------- */

interface TLeave { id: string; kind: 'student' | 'teacher'; studentId: string; batchId: string; name: string; batch: string; from: string; to: string; days: number; reason: string; detail: string; files: AppFile[]; status: 'pending' | 'approved' | 'declined' | 'cancelled'; paid: boolean | null; decidedBy: string; decisionNote: string; at: string }
const range = (l: TLeave) => (l.from === l.to ? formatDate(l.from, { weekday: true }) : `${formatDate(l.from)} – ${formatDate(l.to)} · ${l.days} days`);

export function TeacherLeave() {
  const v = useTV();
  const toast = useToast();
  const { data, error, reload } = usePortalList<{ mine?: TLeave[]; students?: TLeave[]; thisMonth?: { days: number; paid: number; unpaid: number }; paidPerMonth?: number }>('/api/app/leave');
  const [tab, setTab] = useState<'students' | 'mine'>('students');
  const [from, setFrom] = useState(addDays(v.today, 1));
  const [to, setTo] = useState(addDays(v.today, 1));
  const [reason, setReason] = useState('sick');
  const [detail, setDetail] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const att = useAttachPicker({ portal: true });
  if (!data) return <PortalState error={error} />;
  async function call(payload: Record<string, unknown>, done: string) {
    setBusy(true);
    try {
      await portalApi('/api/app/leave', { body: payload });
      toast(done, 'success');
      await reload();
      return true;
    } catch (x) {
      toast((x as Error).message, 'error');
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function ask(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    if (to < from) return setErr('The last day can’t be before the first day.');
    if (reason === 'other' && !detail.trim()) return setErr('Write the reason.');
    if (att.uploading) return setErr('Wait for the files to finish uploading.');
    if (await call({ action: 'ask', from, to, reason, detail: detail.trim(), fileIds: att.ids }, 'Sent to the Admin')) { setDetail(''); att.clear(); }
  }
  const students = data.students ?? [];
  const pending = students.filter((l) => l.status === 'pending');
  return (
    <div>
      <h1 className="mb-4 font-display text-2xl font-extrabold">Leave</h1>
      <div className="mb-4 flex gap-2">
        <button type="button" onClick={() => setTab('students')} className={`rounded-full border px-4 py-1.5 text-sm font-medium ${tab === 'students' ? 'border-brand bg-brand text-white' : 'border-cream-line bg-white'}`}>Students{pending.length ? ` (${pending.length})` : ''}</button>
        <button type="button" onClick={() => setTab('mine')} className={`rounded-full border px-4 py-1.5 text-sm font-medium ${tab === 'mine' ? 'border-brand bg-brand text-white' : 'border-cream-line bg-white'}`}>My leave</button>
      </div>
      {tab === 'students' ? (
        <div className="space-y-2">
          {students.length === 0 ? <div className="card"><EmptyState icon={CalendarX2} title="No leave requests" description="No leave requests" /></div> : students.map((l) => (
            <div key={l.id} className="card card-pad">
              <div className="flex items-center gap-3">
                <div className="min-w-0 flex-1"><div className="text-sm font-semibold">{l.name} <span className="font-normal text-ink-muted">· {l.batch}</span></div><div className="text-[13px] text-ink-muted">{range(l)} · {[REASONS.find((r) => r.key === l.reason)?.label ?? l.reason, l.detail].filter(Boolean).join(' · ')}</div></div>
                <Pill text={STATUS[l.status].label} kind={STATUS[l.status].kind} />
              </div>
              <Attachments files={l.files} compact />
              {l.status === 'pending' && (
                <div className="mt-2 flex gap-2">
                  <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => call({ action: 'decide', id: l.id, decision: 'approve' }, 'Approved. The parent is told.')}><Check className="h-4 w-4" /> Approve</button>
                  <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => { const note = window.prompt('Reason for declining (optional)') ?? ''; call({ action: 'decide', id: l.id, decision: 'decline', note }, 'Declined. The parent is told.'); }}><X className="h-4 w-4" /> Decline</button>
                </div>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <div className="space-y-3">
            {data.thisMonth && (
              <div className="grid grid-cols-3 gap-3">
                <Stat label="Leave this month" value={String(data.thisMonth.days)} />
                <Stat label="Paid" value={String(data.thisMonth.paid)} sub={data.paidPerMonth != null ? `${data.paidPerMonth} allowed` : undefined} />
                <Stat label="Unpaid" value={String(data.thisMonth.unpaid)} tone={data.thisMonth.unpaid ? 'bad' : undefined} />
              </div>
            )}
            <form className="card card-pad space-y-3" onSubmit={ask}>
              <div className="grid grid-cols-2 gap-3">
                <Field label="From"><input type="date" className="input" value={from} onChange={(e) => { setFrom(e.target.value); if (to < e.target.value) setTo(e.target.value); }} /></Field>
                <Field label="To"><input type="date" className="input" min={from} value={to} onChange={(e) => setTo(e.target.value)} /></Field>
              </div>
              <div><span className="label">Reason</span><div className="flex flex-wrap gap-2">{REASONS.map((r) => <button key={r.key} type="button" onClick={() => setReason(r.key)} className={`rounded-full border px-3 py-1.5 text-sm ${reason === r.key ? 'border-brand bg-brand text-white' : 'border-cream-line bg-white'}`}>{r.label}</button>)}</div></div>
              <Field label={reason === 'other' ? 'Write the reason' : 'More details (optional)'}><textarea className="input min-h-[70px]" maxLength={500} value={detail} onChange={(e) => setDetail(e.target.value)} /></Field>
              {att.picker}
              {err && <p className="text-sm text-danger">{err}</p>}
              <button className="btn btn-primary w-full" disabled={busy}><CalendarX2 className="h-4 w-4" /> Ask the Admin for leave</button>
            </form>
          </div>
          <div className="space-y-2">
            {(data.mine ?? []).length === 0 ? <div className="card"><EmptyState icon={CalendarX2} title="No leave asked yet" /></div> : (data.mine ?? []).map((l) => (
              <div key={l.id} className="card card-pad">
                <div className="flex items-center gap-3">
                  <div className="min-w-0 flex-1"><div className="text-sm font-semibold">{range(l)}</div><div className="text-[13px] text-ink-muted">{[REASONS.find((r) => r.key === l.reason)?.label ?? l.reason, l.detail, l.paid === true ? 'Paid' : l.paid === false ? 'Unpaid' : ''].filter(Boolean).join(' · ')}</div></div>
                  <Pill text={STATUS[l.status].label} kind={STATUS[l.status].kind} />
                </div>
                {l.decisionNote && <div className="mt-1 text-[13px] text-ink-muted">“{l.decisionNote}”</div>}
                {l.status === 'pending' && <button type="button" className="btn btn-ghost btn-sm mt-2" disabled={busy} onClick={() => { if (window.confirm('Cancel this leave request?')) call({ action: 'cancel', id: l.id }, 'Cancelled'); }}>Cancel request</button>}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------- Online classes ---------- */

interface Target { kind: 'batch' | 'team'; id: string; label: string; subjects: { id: string; name: string }[]; startTime: string; endTime: string }

export function TeacherOnline() {
  const v = useTV();
  const toast = useToast();
  const { data, error, reload } = usePortalList<{ maxDaysAhead?: number; targets?: Target[]; classes: (OClass & { mine?: boolean; targetId: string })[] }>('/api/app/online-classes');
  const [targetId, setTargetId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [date, setDate] = useState(v.today);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [link, setLink] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  if (!data) return <PortalState error={error} />;
  const targets = data.targets ?? [];
  const t = targets.find((x) => x.id === (targetId || targets[0]?.id));
  async function call(payload: Record<string, unknown>, done: string) {
    setBusy(true);
    try {
      await portalApi('/api/app/online-classes', { body: payload });
      toast(done, 'success');
      await reload();
      return true;
    } catch (x) {
      setErr((x as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function create(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    if (!t) return setErr('You have no class to schedule for.');
    if (await call({ action: 'create', targetId: t.id, subjectId: subjectId || t.subjects[0]?.id || '', date, start: start || t.startTime, end: end || t.endTime, link: link.trim(), note: note.trim() }, 'Scheduled. Parents are told.')) { setLink(''); setNote(''); }
  }
  const list = [...data.classes].sort((a, b) => `${b.date}${b.start}`.localeCompare(`${a.date}${a.start}`));
  return (
    <div>
      <h1 className="mb-1 font-display text-2xl font-extrabold">Online classes</h1>
      <p className="mb-4 text-sm text-ink-muted">Google Meet or Zoom link</p>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <form className="card card-pad h-fit space-y-3" onSubmit={create}>
          <Field label="Class"><select className="select" value={t?.id ?? ''} onChange={(e) => { setTargetId(e.target.value); setSubjectId(''); setStart(''); setEnd(''); }}>{targets.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></Field>
          {t && t.subjects.length > 1 && <Field label="Subject"><select className="select" value={subjectId || t.subjects[0].id} onChange={(e) => setSubjectId(e.target.value)}>{t.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>}
          <div className="grid grid-cols-3 gap-3">
            <Field label="Day"><input type="date" className="input" min={v.today} max={data.maxDaysAhead ? addDays(v.today, data.maxDaysAhead) : undefined} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
            <Field label="Starts"><input type="time" className="input" value={start || t?.startTime || ''} onChange={(e) => setStart(e.target.value)} /></Field>
            <Field label="Ends"><input type="time" className="input" value={end || t?.endTime || ''} onChange={(e) => setEnd(e.target.value)} /></Field>
          </div>
          <Field label="Meeting link"><input className="input" placeholder="https://meet.google.com/… or https://zoom.us/j/…" value={link} onChange={(e) => setLink(e.target.value)} /></Field>
          <Field label="Note for parents (optional)"><input className="input" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          {err && <p className="text-sm text-danger">{err}</p>}
          <button className="btn btn-primary w-full" disabled={busy}><Plus className="h-4 w-4" /> Schedule</button>
        </form>
        <ListCard>
          {list.length === 0 ? <EmptyState icon={Video} title="No online classes yet" /> : list.map((c) => {
            const p = oPhase(c);
            return (
              <div key={c.id} className="flex items-center gap-3 px-5 py-3">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold">{oTitle(c)}</div>
                  <div className="truncate text-[13px] text-ink-muted">{[dayLabel(c.date, v.today), `${time12(c.start)}–${time12(c.end)}`, c.provider === 'zoom' ? 'Zoom' : 'Google Meet', c.mine === false ? c.teacher : ''].filter(Boolean).join(' · ')}</div>
                </div>
                {p === 'cancelled' ? <Pill text="Cancelled" kind="muted" /> : p === 'done' ? <Pill text="Done" kind="muted" /> : (
                  <>
                    {c.link && (p === 'live' || p === 'soon') && <a className="btn btn-primary btn-sm" href={c.link} target="_blank" rel="noreferrer">Start</a>}
                    {c.mine !== false && <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => { if (window.confirm('Cancel this online class?')) call({ action: 'cancel', id: c.id }, 'Cancelled'); }}>Cancel</button>}
                  </>
                )}
              </div>
            );
          })}
        </ListCard>
      </div>
    </div>
  );
}

/* ---------- Gallery ---------- */

export function TeacherGallery() {
  const v = useTV();
  const { act, busy } = useAct();
  const [batchId, setBatchId] = useState(v.batches[0]?.id ?? '');
  const [caption, setCaption] = useState('');
  const att = useAttachPicker({ portal: true, videos: true });
  const [err, setErr] = useState('');
  async function post(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    if (!att.ids.length) return setErr('Add at least one photo or video.');
    if (att.uploading) return setErr('Wait for the files to finish uploading.');
    if (await act('/api/app/teacher/gallery', { action: 'post', batchId, caption: caption.trim(), fileIds: att.ids }, 'Shared with the parents')) { setCaption(''); att.clear(); }
  }
  return (
    <div>
      <h1 className="mb-1 font-display text-2xl font-extrabold">Class gallery</h1>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <form className="card card-pad h-fit space-y-3" onSubmit={post}>
          <Field label="Class"><select className="select" value={batchId} onChange={(e) => setBatchId(e.target.value)}>{v.batches.map((b) => <option key={b.id} value={b.id}>{v.batchLabel(b)}</option>)}</select></Field>
          <Field label="Caption (optional)"><input className="input" maxLength={300} value={caption} onChange={(e) => setCaption(e.target.value)} /></Field>
          {att.picker}
          {err && <p className="text-sm text-danger">{err}</p>}
          <button className="btn btn-primary w-full" disabled={busy}><Images className="h-4 w-4" /> Share</button>
        </form>
        <div className="space-y-3">
          {v.gallery.length === 0 ? <div className="card"><EmptyState icon={Images} title="Nothing shared yet" /></div> : v.gallery.map((g) => (
            <div key={g.id} className="card card-pad">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1 text-[12px] text-ink-muted">{[v.byId.batch.get(g.batchId) ? v.batchLabel(v.byId.batch.get(g.batchId)!) : '', ago(g.at)].filter(Boolean).join(' · ')}</div>
                <button type="button" className="icon-btn text-danger" aria-label="Delete post" disabled={busy} onClick={() => { if (window.confirm('Delete this post?')) act('/api/app/teacher/gallery', { action: 'delete', id: g.id }, 'Deleted'); }}><Trash2 className="h-4 w-4" /></button>
              </div>
              {g.caption && <p className="mt-1 text-sm">{g.caption}</p>}
              <div className="mt-2 grid grid-cols-3 gap-2">
                {g.files.map((f) => f.mime.startsWith('video/') ? <video key={f.id} src={f.url} controls className="aspect-square w-full rounded-xl bg-ink object-cover" /> : (
                  <a key={f.id} href={f.url} target="_blank" rel="noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={f.url} alt={f.name} className="aspect-square w-full rounded-xl object-cover" />
                  </a>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ---------- My attendance & salary ---------- */

export function TeacherWork() {
  const v = useTV();
  const w = v.work ?? { days: [], monthly: 0, payslips: [] };
  const month = v.today.slice(0, 7);
  const thisMonth = w.days.filter((d) => d.day.startsWith(month) && d.inAt);
  const inst = { name: v.institute.name, address: v.branding?.address, phone: v.branding?.phone, email: v.branding?.email, website: v.branding?.website, logoUrl: v.branding?.logoUrl, signatory: v.branding?.signatory };
  const print = (p: (typeof w.payslips)[number]) =>
    printHtml(payslipHtml(inst, { month: monthLabel(p.month), teacher: v.teacher.name, mobile: v.login, days: w.days.filter((d) => d.day.startsWith(p.month) && d.inAt).length, monthly: w.monthly, amount: p.amount, paidOn: p.paidOn, method: p.method, reference: p.reference, id: p.id }));
  return (
    <div>
      <h1 className="mb-4 font-display text-2xl font-extrabold">My attendance & salary</h1>
      <div className="grid grid-cols-2 gap-3">
        <Stat label={`Days checked in · ${monthLabel(month)}`} value={String(thisMonth.length)} />
        <Stat label="Monthly salary" value={w.monthly ? formatMoney(w.monthly) : '—'} sub={w.monthly ? undefined : 'Set by your Admin'} />
      </div>
      <Section title="Payslips">
        <ListCard>
          {w.payslips.length === 0 ? <EmptyState icon={Printer} title="No payslips yet" description="No payments yet" /> : w.payslips.map((p) => (
            <Row key={p.id} onClick={() => print(p)} title={monthLabel(p.month)} sub={`${formatMoney(p.amount)} · paid ${formatDate(p.paidOn, { year: true })}`} right={<span className="text-[13px] font-semibold text-brand">Payslip</span>} />
          ))}
        </ListCard>
      </Section>
      <Section title="Check-ins">
        <ListCard>
          {w.days.length === 0 ? <p className="px-5 py-4 text-sm text-ink-muted">No check-ins yet.</p> : [...w.days].sort((a, b) => b.day.localeCompare(a.day)).slice(0, 40).map((d) => (
            <div key={d.day} className="flex items-center px-5 py-2.5 text-sm">
              <span className="flex-1">{formatDate(d.day, { weekday: true })}</span>
              <span className="text-ink-muted">{d.inAt ? `In ${localClock(d.inAt)}` : ''}{d.outAt ? ` · Out ${localClock(d.outAt)}` : ''}</span>
            </div>
          ))}
        </ListCard>
      </Section>
    </div>
  );
}
