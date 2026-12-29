'use client';

import Link from 'next/link';
import { ArrowLeft, Check, ChevronRight, Pencil, Plus, Trophy, UserPlus, X } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { CardHeader, EmptyState, Field, PageHeader } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';
import type { Level } from '@/lib/activities';
import { appApi, useAppMe } from '@/lib/appApi';
import { formatDate } from '@/lib/format';
import { portalApi } from '@/lib/portalApi';
import { LevelsEditor } from './AcademyView';

/** Same data as the phone app's school "Sports teams". */
interface Team { id: string; sport: string; name: string; coachId: string; weekdays: number[]; startTime: string; endTime: string; active: boolean }
interface Match { id: string; teamId: string; kind: string; title: string; date: string; place: string; studentIds: string[]; results: Record<string, string> }
interface Fitness { id: string; teamId: string; studentId: string; test: string; value: number; unit: string; date: string }
interface TeamsData {
  today: string;
  isOwner: boolean;
  sports: { key: string; label: string }[];
  teams: Team[];
  members: { teamId: string; studentId: string }[];
  attendance: { teamId: string; day: string; absentIds: string[] }[];
  matches: Match[];
  fitness: Fitness[];
  students: { id: string; name: string; code: string; section: string }[];
  teachers: { id: string; name: string }[];
  levels: Record<string, Level[]>;
  progress: { studentId: string; activity: string; level: number; skillsDone: string[] }[];
}

const API = '/api/app/teams';

/** Admin pages use the website session; a coach on the teacher web uses the teacher's sign-in. */
type Call = <T = unknown>(path: string, opts?: { body?: unknown }) => Promise<T>;
const Mode = createContext<{ call: Call; base: string; portal: boolean }>({ call: appApi, base: '/teams', portal: false });
export function TeamsCoachMode({ children }: { children: React.ReactNode }) {
  return <Mode.Provider value={{ call: portalApi, base: '/teach/teams', portal: true }}>{children}</Mode.Provider>;
}
const useMode = () => useContext(Mode);
const RESULTS = ['Winner', 'Runner-up', 'Third place', 'Selected for district', 'Selected for state', 'Best player', 'Participated', 'Lost', 'Absent'];
const TESTS = [
  { name: '50 m sprint', unit: 's' }, { name: '600 m run', unit: 'min' }, { name: 'Shuttle run', unit: 's' }, { name: 'Long jump', unit: 'm' },
  { name: 'Push-ups', unit: 'reps' }, { name: 'Sit-ups', unit: 'reps' }, { name: 'Sit and reach', unit: 'cm' },
];
const DAYS = [{ d: 1, l: 'Mon' }, { d: 2, l: 'Tue' }, { d: 3, l: 'Wed' }, { d: 4, l: 'Thu' }, { d: 5, l: 'Fri' }, { d: 6, l: 'Sat' }, { d: 0, l: 'Sun' }];
const TIMES = Array.from({ length: 33 }, (_, i) => {
  const m = 6 * 60 + i * 30;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
});
const time12 = (v: string) => {
  if (!v) return '';
  const [h, m] = v.split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};
const endOf = (x: string) => {
  const [h, m] = x.split(':').map(Number);
  const e = h * 60 + m + 60;
  return `${String(Math.floor(e / 60)).padStart(2, '0')}:${String(e % 60).padStart(2, '0')}`;
};
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);
const daysText = (w: number[]) => DAYS.filter((x) => w.includes(x.d)).map((x) => x.l).join(', ');

function useTeams() {
  const { call, portal } = useMode();
  const { me, error: meError } = useAppMe();
  const [data, setData] = useState<TeamsData | null>(null);
  const [error, setError] = useState('');
  const reload = useCallback(() => call<TeamsData>(API).then((d) => { setData(d); setError(''); }).catch((e) => setError((e as Error).message)), [call]);
  useEffect(() => {
    if (portal || me) reload();
  }, [portal, me, reload]);
  return { data, error: portal ? error : meError || error, reload };
}

const Wait = ({ error }: { error: string }) => <div className={`card card-pad text-sm ${error ? 'text-danger' : 'text-ink-muted'}`}>{error || 'Loading…'}</div>;

/** List of teams, with "New team". */
export function TeamsView() {
  const { base } = useMode();
  const { data, error, reload } = useTeams();
  const [editing, setEditing] = useState<Team | 'new' | null>(null);
  if (!data) return <Wait error={error} />;
  const sportName = (k: string) => data.sports.find((x) => x.key === k)?.label ?? k;
  const coach = (id: string) => data.teachers.find((t) => t.id === id)?.name;
  return (
    <div>
      <PageHeader
        title="Sports teams"
actions={data.isOwner ? <button type="button" className="btn btn-primary" onClick={() => setEditing('new')}><Plus className="h-4 w-4" /> New team</button> : undefined}
      />
      {editing && <TeamForm data={data} team={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} reload={reload} />}
      {data.sports.length === 0 && <div className="card card-pad mb-4 text-sm text-ink-muted">No sports set up yet.</div>}
      <div className="card overflow-hidden">
        {data.teams.length === 0 ? (
          <EmptyState icon={Trophy} title="No teams yet"/>
        ) : (
          <div className="divide-y divide-cream-line">
            {data.teams.map((t) => {
              const n = data.members.filter((m) => m.teamId === t.id).length;
              return (
                <Link key={t.id} href={`${base}/${t.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-cream-soft">
                  <Trophy className="h-5 w-5 text-brand" />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold">{sportName(t.sport)} · {t.name}</div>
                    <div className="truncate text-[13px] text-ink-muted">
                      {[`${n} player${n === 1 ? '' : 's'}`, coach(t.coachId) ? `Coach ${coach(t.coachId)}` : 'No coach yet', t.weekdays.length ? `${daysText(t.weekdays)} ${time12(t.startTime)}` : ''].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 text-ink-muted" />
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function TeamForm({ data, team, onClose, reload }: { data: TeamsData; team?: Team; onClose: () => void; reload: () => Promise<void> }) {
  const toast = useToast();
  const [sport, setSport] = useState(team?.sport ?? data.sports[0]?.key ?? '');
  const [name, setName] = useState(team?.name ?? '');
  const [coachId, setCoachId] = useState(team?.coachId ?? '');
  const [days, setDays] = useState<number[]>(team?.weekdays ?? [1, 3, 5]);
  const [start, setStart] = useState(team?.startTime || '16:00');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!sport) return setError('Choose the sport.');
    if (!name.trim()) return setError('Enter a team name.');
    setBusy(true);
    try {
      await appApi(API, { body: { action: 'team', id: team?.id, sport, name: name.trim(), coachId, weekdays: days, startTime: start, endTime: endOf(start) } });
      toast(team ? 'Team saved' : 'Team created', 'success');
      await reload();
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="card card-pad mb-5" onSubmit={save}>
      <div className="mb-3 flex items-center">
        <h2 className="h2 flex-1">{team ? 'Edit team' : 'New team'}</h2>
        <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}><X className="h-4 w-4" /></button>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Sport">
          <select className="select" value={sport} onChange={(e) => setSport(e.target.value)}>
            {!sport && <option value="">Choose the sport</option>}
            {data.sports.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
          </select>
        </Field>
        <Field label="Team name"><input className="input" maxLength={60} placeholder="e.g. Under-14 Boys" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Coach">
          <select className="select" value={coachId} onChange={(e) => setCoachId(e.target.value)}>
            <option value="">Not set yet</option>
            {data.teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </Field>
        <Field label="Practice starts (1 hour)">
          <select className="select" value={start} onChange={(e) => setStart(e.target.value)}>
            {TIMES.map((t) => <option key={t} value={t}>{time12(t)}</option>)}
          </select>
        </Field>
      </div>
      <span className="label mt-4">Practice days</span>
      <div className="flex flex-wrap gap-2">
        {DAYS.map((x) => {
          const on = days.includes(x.d);
          return (
            <button key={x.d} type="button" aria-pressed={on} onClick={() => setDays(on ? days.filter((y) => y !== x.d) : [...days, x.d])} className={`rounded-full border px-3 py-1.5 text-sm font-medium ${on ? 'border-brand bg-brand text-white' : 'border-cream-line bg-white'}`}>
              {x.l}
            </button>
          );
        })}
      </div>
      {error && <p className="mt-3 text-sm text-danger">{error}</p>}
      <button className="btn btn-primary mt-4" disabled={busy}><Check className="h-4 w-4" /> {busy ? 'Saving…' : 'Save team'}</button>
    </form>
  );
}

type Tab = 'players' | 'practice' | 'levels' | 'matches' | 'fitness';
const TABS: [Tab, string][] = [['players', 'Players'], ['practice', 'Practice'], ['levels', 'Levels'], ['matches', 'Matches'], ['fitness', 'Fitness']];
type P = { data: TeamsData; team: Team; players: TeamsData['students']; post: (b: Record<string, unknown>, done: string) => Promise<boolean>; busy: boolean };

/** One team: players, practice attendance, levels & skills, matches & results, fitness tests. */
export function TeamDetailView({ id }: { id: string }) {
  const toast = useToast();
  const { call, base } = useMode();
  const { data, error, reload } = useTeams();
  const [tab, setTab] = useState<Tab>('players');
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!data) return <Wait error={error} />;
  const team = data.teams.find((t) => t.id === id);
  if (!team) return <div className="card card-pad text-sm text-ink-muted">Team not found. <Link className="text-brand underline" href={base}>Back to teams</Link></div>;
  const players = data.members.filter((m) => m.teamId === id).map((m) => data.students.find((s) => s.id === m.studentId)).filter(Boolean) as TeamsData['students'];
  players.sort((a, b) => a.name.localeCompare(b.name));
  const sportLabel = data.sports.find((x) => x.key === team.sport)?.label ?? team.sport;
  async function post(body: Record<string, unknown>, done: string) {
    setBusy(true);
    try {
      await call(API, { body: { teamId: id, ...body } });
      await reload();
      toast(done, 'success');
      return true;
    } catch (e) {
      toast((e as Error).message, 'error');
      return false;
    } finally {
      setBusy(false);
    }
  }
  const p: P = { data, team, players, post, busy };
  const coach = data.teachers.find((t) => t.id === team.coachId)?.name;
  return (
    <div>
      <Link href={base} className="mb-3 inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink"><ArrowLeft className="h-4 w-4" /> Sports teams</Link>
      <PageHeader
        title={`${sportLabel} · ${team.name}`}
        description={[coach ? `Coach ${coach}` : 'No coach yet', team.weekdays.length ? `${daysText(team.weekdays)}, ${time12(team.startTime)}–${time12(team.endTime)}` : ''].filter(Boolean).join(' · ')}
        actions={data.isOwner ? <button type="button" className="btn btn-ghost" onClick={() => setEditing((v) => !v)}><Pencil className="h-4 w-4" /> Edit team</button> : undefined}
      />
      {editing && <TeamForm data={data} team={team} onClose={() => setEditing(false)} reload={reload} />}
      <div className="mb-4 flex flex-wrap gap-2">
        {TABS.map(([k, l]) => (
          <button key={k} type="button" onClick={() => setTab(k)} className={`rounded-full border px-4 py-1.5 text-sm font-medium ${tab === k ? 'border-brand bg-brand text-white' : 'border-cream-line bg-white'}`}>{l}</button>
        ))}
      </div>
      {tab === 'players' ? <Players {...p} /> : tab === 'practice' ? <Practice {...p} /> : tab === 'levels' ? <Levels {...p} reload={reload} /> : tab === 'matches' ? <Matches {...p} /> : <FitnessTab {...p} />}
    </div>
  );
}

function Players({ data, players, post, busy }: P) {
  const [q, setQ] = useState('');
  const ids = new Set(players.map((x) => x.id));
  const n = q.trim().toLowerCase();
  const found = n ? data.students.filter((x) => !ids.has(x.id) && `${x.name} ${x.code} ${x.section}`.toLowerCase().includes(n)).slice(0, 8) : [];
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <div className="card card-pad h-fit">
        <CardHeader title="Add players (from any class)" />
        <input className="input" placeholder="Search by name, ID or class" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="mt-2 divide-y divide-cream-line">
          {found.map((x) => (
            <div key={x.id} className="flex items-center gap-3 py-2">
              <div className="min-w-0 flex-1"><div className="text-sm font-medium">{x.name}</div><div className="text-[13px] text-ink-muted">{x.section} · {x.code}</div></div>
              <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => post({ action: 'members', add: [x.id] }, `${x.name} added`)}><UserPlus className="h-4 w-4" /> Add</button>
            </div>
          ))}
          {n && !found.length && <p className="py-2 text-sm text-ink-muted">No student found.</p>}
        </div>
      </div>
      <div className="card overflow-hidden">
        <div className="card-pad pb-2"><CardHeader title={`Players (${players.length})`} /></div>
        {players.length === 0 ? <EmptyState icon={Trophy} title="No players yet" /> : (
          <div className="divide-y divide-cream-line">
            {players.map((x) => (
              <div key={x.id} className="flex items-center gap-3 px-5 py-2.5">
                <div className="min-w-0 flex-1"><div className="text-sm font-semibold">{x.name}</div><div className="text-[13px] text-ink-muted">{x.section}</div></div>
                <button type="button" className="icon-btn" aria-label={`Remove ${x.name}`} disabled={busy} onClick={() => post({ action: 'members', remove: [x.id] }, `${x.name} removed from the team`)}><X className="h-4 w-4" /></button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function Practice({ data, team, players, post, busy }: P) {
  const [day, setDay] = useState(data.today);
  const saved = data.attendance.find((a) => a.teamId === team.id && a.day === day);
  const [absent, setAbsent] = useState<Record<string, string[]>>({});
  const cur = absent[day] ?? saved?.absentIds ?? [];
  const held = data.attendance.filter((a) => a.teamId === team.id).length;
  return (
    <div className="max-w-2xl">
      <Field label="Practice day">
        <select className="select" value={day} onChange={(e) => setDay(e.target.value)}>
          {Array.from({ length: 14 }, (_, i) => addDays(data.today, -i)).map((x) => (
            <option key={x} value={x}>{i18Day(x, data.today)}{data.attendance.some((a) => a.teamId === team.id && a.day === x) ? ' · marked' : ''}</option>
          ))}
        </select>
      </Field>
      <div className="card mt-3 overflow-hidden">
        {players.length === 0 ? <EmptyState icon={Trophy} title="Add players first" /> : (
          <div className="divide-y divide-cream-line">
            {players.map((x) => {
              const off = cur.includes(x.id);
              return (
                <button key={x.id} type="button" onClick={() => setAbsent((m) => ({ ...m, [day]: off ? cur.filter((y) => y !== x.id) : [...cur, x.id] }))} className="flex w-full items-center gap-3 px-5 py-2.5 text-left hover:bg-cream-soft">
                  <span className="flex-1 text-sm font-medium">{x.name}</span>
                  <span className={`pill ${off ? 'pill-danger' : 'pill-green'}`}>{off ? 'Absent' : 'Present'}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
      {players.length > 0 && <button type="button" className="btn btn-primary mt-3 w-full" disabled={busy} onClick={() => post({ action: 'practice', day, absentIds: cur }, 'Practice attendance saved')}><Check className="h-4 w-4" /> {saved ? 'Update practice' : 'Save practice'}</button>}
      <p className="mt-2 text-center text-[13px] text-ink-muted">Click a name to mark absent. {held} practices marked in the last 90 days.</p>
    </div>
  );
}

const i18Day = (iso: string, today: string) => (iso === today ? 'Today' : iso === addDays(today, -1) ? 'Yesterday' : formatDate(iso, { year: false }));

function Levels({ data, team, players, post, busy, reload }: P & { reload: () => Promise<void> }) {
  const toast = useToast();
  const { call } = useMode();
  const levels = data.levels[team.sport] ?? [];
  const [open, setOpen] = useState<string | null>(null);
  const [ticks, setTicks] = useState<Record<string, string[]>>({});
  const [edit, setEdit] = useState(false);
  if (edit) {
    return (
      <div className="max-w-3xl">
        <button type="button" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink" onClick={() => setEdit(false)}><ArrowLeft className="h-4 w-4" /> Back to players</button>
        <LevelsEditor
          word="Level"
          levels={levels}
          onSave={async (l) => {
            await call(API, { body: { action: 'levels', sport: team.sport, levels: l } });
            await reload();
            toast('Levels saved', 'success');
            setEdit(false);
          }}
        />
      </div>
    );
  }
  return (
    <div className="max-w-3xl">
      <button type="button" className="mb-3 text-sm font-medium text-brand underline" onClick={() => setEdit(true)}>Edit levels & skills for this sport</button>
      <div className="card overflow-hidden">
        {players.length === 0 ? <EmptyState icon={Trophy} title="Add players first" /> : (
          <div className="divide-y divide-cream-line">
            {players.map((x) => {
              const pr = data.progress.find((q) => q.studentId === x.id && q.activity === team.sport);
              const lvl = levels[pr?.level ?? 0];
              const done = ticks[x.id] ?? pr?.skillsDone ?? [];
              const isOpen = open === x.id;
              return (
                <div key={x.id} className="px-5 py-3">
                  <button type="button" className="flex w-full items-center gap-3 text-left" onClick={() => setOpen(isOpen ? null : x.id)}>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold">{x.name}</div>
                      <div className="text-[13px] text-ink-muted">{lvl ? `${lvl.name} · ${done.length}/${lvl.skills.length} skills` : 'All levels complete'}</div>
                    </div>
                    <ChevronRight className={`h-4 w-4 text-ink-muted transition ${isOpen ? 'rotate-90' : ''}`} />
                  </button>
                  {isOpen && lvl && (
                    <div className="mt-3 space-y-1.5">
                      {lvl.skills.map((k) => {
                        const on = done.includes(k.id);
                        return (
                          <label key={k.id} className="flex cursor-pointer items-center gap-2 text-sm">
                            <input type="checkbox" className="h-4 w-4 accent-brand" checked={on} onChange={() => setTicks((m) => ({ ...m, [x.id]: on ? done.filter((y) => y !== k.id) : [...done, k.id] }))} />
                            {k.name}
                          </label>
                        );
                      })}
                      <div className="flex gap-2 pt-2">
                        <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => post({ action: 'progress', studentId: x.id, skillsDone: done }, 'Saved')}>Save</button>
                        <button type="button" className="btn btn-primary btn-sm" disabled={busy || done.length < lvl.skills.length} onClick={() => post({ action: 'progress', studentId: x.id, complete: true }, `${lvl.name} complete. The parent gets a certificate.`)}>Complete level</button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function Matches({ data, team, players, post, busy }: P) {
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState('match');
  const [date, setDate] = useState(data.today);
  const [place, setPlace] = useState('');
  const [who, setWho] = useState<string[]>([]);
  const [res, setRes] = useState<Record<string, Record<string, string>>>({});
  const list = data.matches.filter((m) => m.teamId === team.id);
  const name = (sid: string) => data.students.find((s) => s.id === sid)?.name ?? 'Student';
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
      <div className="card card-pad h-fit space-y-3">
        <CardHeader title="Add a match or tournament" />
        <Field label="Name"><input className="input" maxLength={80} placeholder="e.g. Inter-school final" value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Type"><select className="select" value={kind} onChange={(e) => setKind(e.target.value)}><option value="match">Match</option><option value="tournament">Tournament</option></select></Field>
          <Field label="Date"><input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        </div>
        <Field label="Place (optional)"><input className="input" maxLength={80} value={place} onChange={(e) => setPlace(e.target.value)} /></Field>
        <div>
          <span className="label">Players</span>
          <div className="flex flex-wrap gap-2">
            {players.map((x) => {
              const on = who.includes(x.id);
              return <button key={x.id} type="button" onClick={() => setWho(on ? who.filter((y) => y !== x.id) : [...who, x.id])} className={`rounded-full border px-3 py-1 text-sm ${on ? 'border-brand bg-brand text-white' : 'border-cream-line bg-white'}`}>{x.name}</button>;
            })}
            {players.length === 0 && <span className="text-sm text-ink-muted">Add players first.</span>}
          </div>
        </div>
        <button type="button" className="btn btn-primary w-full" disabled={busy} onClick={async () => { if (await post({ action: 'match', title, kind, date, place, studentIds: who }, 'Added. Set results after it’s played.')) { setTitle(''); setWho([]); setPlace(''); } }}><Plus className="h-4 w-4" /> Add</button>
      </div>
      <div className="space-y-3">
        {list.length === 0 ? <div className="card"><EmptyState icon={Trophy} title="No matches yet" /></div> : list.map((m) => {
          const cur = res[m.id] ?? m.results;
          return (
            <div key={m.id} className="card card-pad">
              <div className="mb-2">
                <div className="text-sm font-semibold">{m.title}</div>
                <div className="text-[13px] text-ink-muted">{[m.kind === 'tournament' ? 'Tournament' : 'Match', formatDate(m.date, { year: true }), m.place].filter(Boolean).join(' · ')}</div>
              </div>
              <div className="divide-y divide-cream-line">
                {m.studentIds.map((sid) => (
                  <div key={sid} className="flex items-center gap-3 py-2">
                    <span className="flex-1 text-sm">{name(sid)}</span>
                    <select className="select w-48" value={cur[sid] ?? ''} onChange={(e) => setRes((x) => ({ ...x, [m.id]: { ...cur, [sid]: e.target.value } }))}>
                      <option value="">Result</option>
                      {RESULTS.map((r) => <option key={r} value={r}>{r}</option>)}
                    </select>
                  </div>
                ))}
              </div>
              <button type="button" className="btn btn-primary btn-sm mt-2" disabled={busy} onClick={() => post({ action: 'results', matchId: m.id, results: cur }, 'Results saved')}><Check className="h-4 w-4" /> Save results</button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function FitnessTab({ data, team, players, post, busy }: P) {
  const [sid, setSid] = useState('');
  const [test, setTest] = useState(TESTS[0].name);
  const [value, setValue] = useState('');
  const unit = TESTS.find((t) => t.name === test)?.unit ?? '';
  const list = data.fitness.filter((f) => f.teamId === team.id);
  const name = (id: string) => data.students.find((s) => s.id === id)?.name ?? 'Student';
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
      <div className="card card-pad h-fit space-y-3">
        <CardHeader title="Add a fitness test result" />
        <Field label="Student">
          <select className="select" value={sid} onChange={(e) => setSid(e.target.value)}>
            <option value="">Choose</option>
            {players.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Test"><select className="select" value={test} onChange={(e) => setTest(e.target.value)}>{TESTS.map((t) => <option key={t.name} value={t.name}>{t.name} ({t.unit})</option>)}</select></Field>
          <Field label={`Result (${unit})`}><input className="input" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value.replace(/[^\d.]/g, '').slice(0, 7))} /></Field>
        </div>
        <button type="button" className="btn btn-primary w-full" disabled={busy || !sid || !value} onClick={async () => { if (await post({ action: 'fitness', studentId: sid, test, value: Number(value), unit, date: data.today }, 'Saved')) setValue(''); }}><Check className="h-4 w-4" /> Save result</button>
      </div>
      <div className="card overflow-hidden">
        <div className="card-pad pb-2"><CardHeader title="Results" /></div>
        {list.length === 0 ? <EmptyState icon={Trophy} title="No tests yet" /> : (
          <table className="table-base">
            <thead><tr><th>Student</th><th>Test</th><th>Result</th><th>Date</th></tr></thead>
            <tbody>
              {list.slice(0, 60).map((f) => (
                <tr key={f.id}><td>{name(f.studentId)}</td><td>{f.test}</td><td className="num">{f.value} {f.unit}</td><td>{formatDate(f.date)}</td></tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
