'use client';

import { Check, Copy, KeyRound, MessageCircle, Power, RefreshCw, Users, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { CardHeader, EmptyState, Field, PageHeader } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';
import { appApi, useOwnerData, type OwnerData } from '@/lib/appApi';
import { formatDate } from '@/lib/format';
import { intlDigits, localNow, words } from '@/lib/region';
import { ago } from './NoticesView';

/** Same as the phone app's "App logins", "Password requests" and "Teacher activity" for the Admin. */

interface AppLogin { id: string; role: 'teacher' | 'family'; login: string; name: string; links: { teacherId?: string; studentIds?: string[] }; active: boolean; lastLoginAt: string | null }
interface Student { id: string; code: string; name: string; status: string; batchId: string; classId: string; parentName: string; parentPhone: string; joinedOn?: string }
interface Teacher { id: string; name: string; phone?: string }
type Data = OwnerData & { logins: AppLogin[] };
type Shown = { name: string; role: 'teacher' | 'family'; login: string; password: string; phone: string };

const API = '/api/app/owner/logins';

function waLink(phone: string, text: string) {
  const d = intlDigits(phone);
  return d ? `https://wa.me/${d}?text=${encodeURIComponent(text)}` : '';
}
function loginMessage(inst: string, code: string, who: 'family' | 'teacher', name: string, login: string, pw: string) {
  return `${who === 'family' ? `Dear parent of ${name}` : `Hello ${name}`}, your Power My Tutor login for ${inst}:\n`
    + `1. Install "Power My Tutor" from the Play Store, or open the website and choose "${who === 'family' ? 'Parent / student' : 'Teacher'}"\n`
    + `Institute code: ${code}\n${who === 'family' ? 'Student ID' : words().mobile}: ${login}\nPassword: ${pw}`;
}

function CopyBtn({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigator.clipboard?.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); })}>
      {done ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {done ? 'Copied' : label}
    </button>
  );
}

/** "Send it now": a new password, shown once, with WhatsApp and Copy. */
function ShownPasswords({ list, inst, code, onClose }: { list: Shown[]; inst: string; code: string; onClose: () => void }) {
  const [sent, setSent] = useState<Set<string>>(new Set());
  return (
    <div className="card card-pad mb-5 border-brand">
      <div className="flex items-start gap-3">
        <div className="flex-1">
          <h2 className="h2">{list.length === 1 ? 'Login ready' : `${list.length} logins ready`}</h2>
          <p className="text-[13px] text-ink-muted">Send {list.length === 1 ? 'it' : 'each one'} now: passwords are shown only here. You can make a new one any time.</p>
        </div>
        <button type="button" className="icon-btn" aria-label="Close" onClick={() => { if (sent.size >= list.length || window.confirm('Passwords not sent will not be shown again. Close?')) onClose(); }}><X className="h-4 w-4" /></button>
      </div>
      <div className="mt-3 divide-y divide-cream-line">
        {list.map((c) => {
          const msg = loginMessage(inst, code, c.role, c.name, c.login, c.password);
          const wa = c.phone ? waLink(c.phone, msg) : '';
          return (
            <div key={c.login} className="flex flex-wrap items-center gap-2 py-2">
              <div className="min-w-0 flex-1"><div className="text-sm font-semibold">{c.name}{sent.has(c.login) && <Check className="ml-1 inline h-4 w-4 text-green" />}</div><div className="text-[13px] text-ink-muted">{c.login} · password <b className="font-mono text-ink">{c.password}</b></div></div>
              {wa && <a className="btn btn-primary btn-sm" href={wa} target="_blank" rel="noreferrer" onClick={() => setSent((s) => new Set(s).add(c.login))}><MessageCircle className="h-4 w-4" /> WhatsApp</a>}
              <span onClick={() => setSent((s) => new Set(s).add(c.login))}><CopyBtn text={msg} label="Copy message" /></span>
            </div>
          );
        })}
      </div>
      <p className="mt-2 text-[13px] text-ink-muted">{sent.size} of {list.length} sent.</p>
    </div>
  );
}

export function LoginsView() {
  const toast = useToast();
  const { data: raw, error, reload } = useOwnerData();
  const data = raw as Data | null;
  const [tab, setTab] = useState<'families' | 'teachers'>('families');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState('');
  const [shown, setShown] = useState<Shown[] | null>(null);
  const [newT, setNewT] = useState<{ t: Teacher; login: string; password: string } | null>(null);
  const lists = useMemo(() => {
    if (!data) return null;
    const students = (data.collections.students ?? []) as Student[];
    const teachers = (data.collections.teachers ?? []) as Teacher[];
    const fam = data.logins.filter((l) => l.role === 'family');
    const withLogin = new Set(fam.flatMap((l) => l.links.studentIds ?? []));
    const missing = students.filter((s) => s.status === 'active' && s.code && !withLogin.has(s.id));
    const tea = teachers.map((t) => ({ t, login: data.logins.find((l) => l.role === 'teacher' && l.links.teacherId === t.id) }));
    return { students, teachers, fam, missing, tea };
  }, [data]);
  if (!data || !lists) return <div className={`card card-pad text-sm ${error ? 'text-danger' : 'text-ink-muted'}`}>{error || 'Loading…'}</div>;
  const inst = data.institute.name;
  const code = data.institute.code;
  const phoneOf = (l: AppLogin) => (l.role === 'family' ? lists.students.find((s) => s.id === l.links.studentIds?.[0])?.parentPhone : lists.teachers.find((t) => t.id === l.links.teacherId)?.phone) ?? '';

  async function createAll() {
    if (!window.confirm(`Create ${lists!.missing.length} logins?`)) return;
    setBusy('bulk');
    const all: Shown[] = [];
    try {
      for (let i = 0; i < 150; i++) {
        const r = await appApi<{ created: { studentId: string; name: string; login: string; password: string; parentPhone: string }[]; remaining: number }>(API, { body: { action: 'bulk-family' } });
        all.push(...r.created.map((c) => ({ name: c.name, role: 'family' as const, login: c.login, password: c.password, phone: c.parentPhone })));
        if (r.remaining <= 0 || r.created.length === 0) break;
      }
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      if (all.length) setShown(all);
      setBusy('');
      await reload();
    }
  }
  async function reset(l: AppLogin) {
    if (!window.confirm(`Make a new password for ${l.name}? The old one stops working.`)) return;
    setBusy(l.id);
    try {
      const r = await appApi<{ password: string }>(API, { body: { action: 'reset', accountId: l.id, random: true } });
      setShown([{ name: l.name, role: l.role, login: l.login, password: r.password, phone: phoneOf(l) }]);
      await reload();
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy('');
    }
  }
  async function toggle(l: AppLogin) {
    if (l.active && !window.confirm(`Switch off ${l.name}’s login?`)) return;
    setBusy(l.id);
    try {
      await appApi(API, { body: { action: 'active', accountId: l.id, active: !l.active } });
      toast(l.active ? 'Login switched off' : 'Login switched on', 'success');
      await reload();
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy('');
    }
  }
  async function createTeacher(e: React.FormEvent) {
    e.preventDefault();
    if (!newT) return;
    setBusy('teacher');
    try {
      const r = await appApi<{ login: string }>(API, { body: { action: 'create', role: 'teacher', teacherId: newT.t.id, login: newT.login, password: newT.password } });
      setShown([{ name: newT.t.name, role: 'teacher', login: r.login, password: newT.password, phone: newT.t.phone ?? '' }]);
      setNewT(null);
      await reload();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy('');
    }
  }

  const n = q.trim().toLowerCase();
  const famRows = lists.fam.filter((l) => !n || l.name.toLowerCase().includes(n) || l.login.toLowerCase().includes(n)).sort((a, b) => a.name.localeCompare(b.name));
  const row = (l: AppLogin) => (
    <div key={l.id} className="flex flex-wrap items-center gap-2 px-5 py-3">
      <div className="min-w-0 flex-1">
        <div className={`text-sm font-semibold ${l.active ? '' : 'text-ink-muted line-through'}`}>{l.name}</div>
        <div className="text-[13px] text-ink-muted">{l.login} · {l.lastLoginAt ? `last signed in ${ago(l.lastLoginAt)}` : 'not signed in yet'}</div>
      </div>
      {!l.active && <span className="pill pill-muted">Off</span>}
      <button type="button" className="btn btn-ghost btn-sm" disabled={busy === l.id} onClick={() => reset(l)}><RefreshCw className="h-4 w-4" /> New password</button>
      <button type="button" className="btn btn-ghost btn-sm" disabled={busy === l.id} onClick={() => toggle(l)}><Power className="h-4 w-4" /> {l.active ? 'Switch off' : 'Switch on'}</button>
    </div>
  );

  return (
    <div>
      <PageHeader title="App logins"/>
      {shown && <ShownPasswords list={shown} inst={inst} code={code} onClose={() => setShown(null)} />}
      <div className="card card-pad mb-5 flex flex-wrap items-center gap-4">
        <div className="flex-1">
          <div className="label">Institute code</div>
          <div className="font-mono font-display text-3xl font-extrabold tracking-wider">{code}</div>
        </div>
        <CopyBtn text={code} label="Copy code" />
      </div>
      <div className="mb-4 flex gap-2">
        <button type="button" onClick={() => setTab('families')} className={`rounded-full border px-4 py-1.5 text-sm font-medium ${tab === 'families' ? 'border-brand bg-brand text-white' : 'border-cream-line bg-white'}`}>Students & parents ({lists.fam.length})</button>
        <button type="button" onClick={() => setTab('teachers')} className={`rounded-full border px-4 py-1.5 text-sm font-medium ${tab === 'teachers' ? 'border-brand bg-brand text-white' : 'border-cream-line bg-white'}`}>Teachers ({lists.tea.filter((x) => x.login).length})</button>
      </div>
      {tab === 'families' ? (
        <>
          {lists.missing.length > 0 && (
            <div className="card card-pad mb-4 flex flex-wrap items-center gap-3">
              <div className="flex-1"><div className="font-semibold">{lists.missing.length} student{lists.missing.length === 1 ? '' : 's'} without a login</div></div>
              <button type="button" className="btn btn-primary" disabled={busy === 'bulk'} onClick={createAll}><Users className="h-4 w-4" /> {busy === 'bulk' ? 'Creating…' : `Create ${lists.missing.length} login${lists.missing.length === 1 ? '' : 's'}`}</button>
            </div>
          )}
          <input className="input mb-3" placeholder="Search by name or student ID" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="card divide-y divide-cream-line overflow-hidden">
            {famRows.length ? famRows.slice(0, 300).map(row) : <EmptyState icon={KeyRound} title={lists.fam.length ? 'No match' : 'No logins yet'} description={lists.fam.length || lists.missing.length ? undefined : 'Add students first. Their parent logins are made here.'} />}
          </div>
        </>
      ) : (
        <div className="card divide-y divide-cream-line overflow-hidden">
          {lists.tea.length === 0 ? <EmptyState icon={Users} title="No teachers" /> : lists.tea.map(({ t, login }) => login ? row(login) : newT?.t.id === t.id ? (
            <form key={t.id} className="space-y-3 px-5 py-3" onSubmit={createTeacher}>
              <div className="text-sm font-semibold">{t.name}: new login</div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={`${words().mobile} number`}><input className="input" inputMode="tel" value={newT.login} onChange={(e) => setNewT({ ...newT, login: e.target.value })} /></Field>
                <Field label="Password (6 or more)"><input className="input" value={newT.password} onChange={(e) => setNewT({ ...newT, password: e.target.value })} /></Field>
              </div>
              <div className="flex gap-2">
                <button className="btn btn-primary btn-sm" disabled={busy === 'teacher'}><Check className="h-4 w-4" /> Create login</button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setNewT(null)}>Cancel</button>
              </div>
            </form>
          ) : (
            <div key={t.id} className="flex items-center gap-3 px-5 py-3">
              <div className="min-w-0 flex-1"><div className="text-sm font-semibold">{t.name}</div><div className="text-[13px] text-ink-muted">No login yet</div></div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setNewT({ t, login: t.phone ?? '', password: Math.random().toString(36).slice(2, 8) + Math.floor(Math.random() * 90 + 10) })}><KeyRound className="h-4 w-4" /> Create login</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------- Password requests ---------- */

interface Req { id: string; accountId: string; role: 'teacher' | 'family'; login: string; name: string; phone: string; at: string; handledAt: string | null }

export function PasswordRequestsView() {
  const toast = useToast();
  const { data: raw, error: dataError } = useOwnerData();
  const [reqs, setReqs] = useState<Req[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [shown, setShown] = useState<Shown[] | null>(null);
  const load = useCallback(() => appApi<{ requests: Req[] }>('/api/app/owner/reset-requests').then((r) => setReqs(r.requests)).catch((e) => setError((e as Error).message)), []);
  useEffect(() => {
    if (raw) load();
  }, [raw, load]);
  if (!reqs || !raw) return <div className={`card card-pad text-sm ${error || dataError ? 'text-danger' : 'text-ink-muted'}`}>{error || dataError || 'Loading…'}</div>;
  async function act(r: Req, action: 'reset' | 'dismiss') {
    if (action === 'dismiss' && !window.confirm(`Mark ${r.name}’s request as handled without a new password?`)) return;
    setBusy(r.id);
    try {
      const out = await appApi<{ password?: string }>('/api/app/owner/reset-requests', { body: { action, id: r.id } });
      if (action === 'reset' && out.password) setShown([{ name: r.name, role: r.role, login: r.login, password: out.password, phone: r.phone }]);
      else toast('Marked as handled', 'info');
      await load();
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy('');
    }
  }
  const open = reqs.filter((r) => !r.handledAt);
  const done = reqs.filter((r) => r.handledAt);
  return (
    <div>
      <PageHeader title="Password requests"/>
      {shown && <ShownPasswords list={shown} inst={raw.institute.name} code={raw.institute.code} onClose={() => setShown(null)} />}
      <div className="card overflow-hidden">
        <div className="card-pad pb-2"><CardHeader title={`Waiting (${open.length})`} /></div>
        {open.length === 0 ? <EmptyState icon={KeyRound} title="No requests" description="You’re all caught up." /> : (
          <div className="divide-y divide-cream-line">
            {open.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center gap-2 px-5 py-3">
                <div className="min-w-0 flex-1"><div className="text-sm font-semibold">{r.name} <span className="font-normal text-ink-muted">· {r.role === 'teacher' ? 'Teacher' : 'Parent'}</span></div><div className="text-[13px] text-ink-muted">{r.login} · asked {ago(r.at)}</div></div>
                <button type="button" className="btn btn-primary btn-sm" disabled={busy === r.id} onClick={() => act(r, 'reset')}><RefreshCw className="h-4 w-4" /> New password</button>
                <button type="button" className="btn btn-ghost btn-sm" disabled={busy === r.id} onClick={() => act(r, 'dismiss')}>Dismiss</button>
              </div>
            ))}
          </div>
        )}
      </div>
      {done.length > 0 && (
        <div className="card mt-5 overflow-hidden">
          <div className="card-pad pb-2"><CardHeader title="Handled in the last 7 days" /></div>
          <div className="divide-y divide-cream-line">
            {done.map((r) => <div key={r.id} className="px-5 py-2.5 text-sm"><b>{r.name}</b> <span className="text-ink-muted">· {r.login} · {ago(r.handledAt!)}</span></div>)}
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------- Teacher activity ---------- */

const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);
const mondayOf = (iso: string) => addDays(iso, -((new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7));
const weekdayOf = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();

interface Batch { id: string; classId: string; name: string; teacherId?: string; weekdays: number[]; startDate?: string; endDate?: string; startTime?: string }
interface Session { batchId: string; date: string }
interface Exam { id: string; date: string; classId: string; batchIds?: string[] }
interface Mark { examId: string; marks: number | null; absent?: boolean }

export function TeacherActivityView() {
  const { data, error } = useOwnerData();
  const [week, setWeek] = useState<'this' | 'last'>('this');
  const [hw, setHw] = useState<Record<string, number> | null>(null);
  const today = data?.today ?? '';
  const from = today ? (week === 'this' ? mondayOf(today) : addDays(mondayOf(today), -7)) : '';
  const to = today ? (week === 'this' ? today : addDays(mondayOf(today), -1)) : '';
  useEffect(() => {
    if (!from) return;
    setHw(null);
    appApi<{ homework: Record<string, number> }>(`/api/app/owner/activity?from=${from}`).then((r) => setHw(r.homework)).catch(() => setHw({}));
  }, [from]);
  const rows = useMemo(() => {
    if (!data || !from) return [];
    const c = data.collections;
    const teachers = (c.teachers ?? []) as Teacher[];
    const batches = (c.batches ?? []) as Batch[];
    const students = (c.students ?? []) as Student[];
    const sessions = (c.attendance ?? []) as Session[];
    const exams = (c.exams ?? []) as Exam[];
    const marks = (c.marks ?? []) as Mark[];
    const days: string[] = [];
    for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
    const runsOn = (b: Batch, d: string) => b.weekdays?.includes(weekdayOf(d)) && (!b.startDate || b.startDate <= d) && (!b.endDate || b.endDate >= d);
    const hasRoster = (b: Batch, d: string) => students.some((s) => s.batchId === b.id && s.status === 'active' && (!s.joinedOn || s.joinedOn <= d));
    const withMarks = new Set(marks.filter((m) => m.marks != null || m.absent).map((m) => m.examId));
    return teachers.map((t) => {
      const mine = batches.filter((b) => b.teacherId === t.id);
      let held = 0;
      let marked = 0;
      for (const b of mine) for (const d of days) if (runsOn(b, d) && hasRoster(b, d)) { held++; if (sessions.some((s) => s.batchId === b.id && s.date === d)) marked++; }
      const ex = exams.filter((e) => e.date >= from && e.date <= to && mine.some((b) => b.classId === e.classId && (!e.batchIds?.length || e.batchIds.includes(b.id))));
      return { t, classes: mine.length, held, marked, exams: ex.length, examsDone: ex.filter((e) => withMarks.has(e.id)).length };
    }).filter((r) => r.classes > 0);
  }, [data, from, to]);
  if (!data) return <div className={`card card-pad text-sm ${error ? 'text-danger' : 'text-ink-muted'}`}>{error || 'Loading…'}</div>;
  return (
    <div>
      <PageHeader title="Teacher activity"/>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {(['this', 'last'] as const).map((w) => <button key={w} type="button" onClick={() => setWeek(w)} className={`rounded-full border px-4 py-1.5 text-sm font-medium ${week === w ? 'border-brand bg-brand text-white' : 'border-cream-line bg-white'}`}>{w === 'this' ? 'This week' : 'Last week'}</button>)}
        <span className="text-[13px] text-ink-muted">{formatDate(from)} – {formatDate(to)}</span>
      </div>
      <NotMarkedToday data={data} />
      <div className="card overflow-hidden">
        {rows.length === 0 ? <EmptyState icon={Users} title="No teachers with classes" /> : (
          <table className="table-base">
            <thead><tr><th>Teacher</th><th>Attendance marked</th><th>Homework given</th><th>Exams with marks</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.t.id}>
                  <td className="font-semibold">{r.t.name}</td>
                  <td><span className={r.held && r.marked < r.held ? 'text-danger' : r.held ? 'text-green' : 'text-ink-muted'}>{r.held ? `${r.marked} of ${r.held} classes` : 'No classes held'}</span></td>
                  <td className="num">{hw ? hw[r.t.id] ?? 0 : '…'}</td>
                  <td>{r.exams ? `${r.examsDone} of ${r.exams}` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

/** The phone app's "Remind teachers": classes that started today but aren't marked yet, with a WhatsApp reminder per teacher. */
function NotMarkedToday({ data }: { data: OwnerData }) {
  const c = data.collections;
  const teachers = (c.teachers ?? []) as Teacher[];
  const batches = (c.batches ?? []) as Batch[];
  const classes = (c.classes ?? []) as { id: string; name: string }[];
  const sessions = (c.attendance ?? []) as Session[];
  const today = data.today;
  const now = localNow().hhmm;
  const wd = weekdayOf(today);
  const pending = batches.filter(
    (b) => b.weekdays?.includes(wd) && (!b.startDate || b.startDate <= today) && (!b.endDate || b.endDate >= today) && (b.startTime ?? '00:00') <= now && !sessions.some((s) => s.batchId === b.id && s.date === today),
  );
  if (!pending.length) return null;
  const name = (b: Batch) => `${classes.find((k) => k.id === b.classId)?.name ?? ''} ${b.name}`.trim();
  const groups = [...new Set(pending.map((b) => b.teacherId ?? ''))].map((id) => ({ teacher: teachers.find((t) => t.id === id), batches: pending.filter((b) => (b.teacherId ?? '') === id) }));
  return (
    <section className="card card-pad mb-4 border-brand/30">
      <CardHeader title="Not marked yet today" sub={`${pending.length} class${pending.length === 1 ? '' : 'es'} started today but ${pending.length === 1 ? 'isn’t' : 'aren’t'} marked. Send each teacher a reminder.`} />
      <ul className="mt-3 divide-y divide-ink/[0.06]">
        {groups.map(({ teacher, batches: bs }) => {
          const msg = teacher ? `Hi ${teacher.name.split(' ')[0]}, please mark today's attendance (${formatDate(today)}) for ${bs.map(name).join(', ')} in the Power My Tutor app. Thank you.` : '';
          const phone = teacher?.phone ? intlDigits(teacher.phone) : '';
          return (
            <li key={teacher?.id ?? 'none'} className="flex flex-wrap items-center gap-3 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">{teacher?.name ?? 'No teacher assigned'}</span>
                <span className="block text-[12px] text-ink-muted">{bs.map((b) => `${name(b)}${b.startTime ? ` (${b.startTime})` : ''}`).join(', ')}</span>
              </span>
              {phone ? (
                <a className="btn-ghost btn-sm" href={`https://wa.me/${phone}?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer">
                  <MessageCircle className="h-4 w-4" strokeWidth={1.8} />
                  Remind on WhatsApp
                </a>
              ) : (
                <span className="text-[12px] text-ink-muted">{teacher ? 'No phone number saved' : ''}</span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
