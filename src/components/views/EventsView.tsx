'use client';

import { Award, CalendarDays, ChevronRight, Plus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Chips } from '@/components/views/NoticesView';
import { CardHeader, EmptyState, Field, PageHeader } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';
import { appApi, useOwnerData, type OwnerData } from '@/lib/appApi';
import { addDays, formatDate } from '@/lib/format';

export const EVENT_KINDS = [
  { id: 'recital', label: 'Recital / show' },
  { id: 'tournament', label: 'Tournament' },
  { id: 'grading', label: 'Belt grading / exam' },
  { id: 'competition', label: 'Competition' },
  { id: 'other', label: 'Other event' },
];
const kindLabel = (k: string) => EVENT_KINDS.find((x) => x.id === k)?.label ?? 'Event';
const RESULTS = ['Winner', 'Runner-up', 'Third place', 'Passed', 'Participated', 'Absent'] as const;

interface OwnerEvent { id: string; centerId: string | null; kind: string; title: string; date: string; place: string; studentIds: string[]; results: Record<string, string>; resultsGiven: boolean }
interface Stu { id: string; name: string; batchId: string; status?: string }
interface Batch { id: string; name: string; classId: string }

/** Students, batches and level names from the Admin's data (same as the phone app). */
export function rosterOf(data: OwnerData | null) {
  const students = ((data?.collections.students ?? []) as Stu[]);
  const batches = ((data?.collections.batches ?? []) as Batch[]);
  const classes = new Map(((data?.collections.classes ?? []) as { id: string; name: string }[]).map((c) => [c.id, c.name]));
  const batchName = (b: Batch) => [classes.get(b.classId), b.name].filter(Boolean).join(' · ');
  return { students, active: students.filter((s) => (s.status ?? 'active') === 'active'), batches, batchName, studentById: new Map(students.map((s) => [s.id, s])), batchById: new Map(batches.map((b) => [b.id, b])) };
}

function useEvents(enabled: boolean) {
  const [list, setList] = useState<OwnerEvent[] | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => appApi<{ events: OwnerEvent[] }>('/api/app/owner/events').then((r) => setList(r.events)).catch((e) => setError((e as Error).message)), []);
  useEffect(() => {
    if (enabled) load();
  }, [enabled, load]);
  return { list, error, load };
}

/** Same as the phone app's Admin "Events": recitals, tournaments, belt gradings; results give certificates. */
export function EventsView() {
  const { data, error: dataError } = useOwnerData();
  const { list, error, load } = useEvents(Boolean(data));
  const [adding, setAdding] = useState(false);
  if (!data || !list) return <div className={`card card-pad text-sm ${dataError || error ? 'text-danger' : 'text-ink-muted'}`}>{dataError || error || 'Loading…'}</div>;
  const today = data.today;
  const upcoming = list.filter((e) => e.date >= today).sort((a, b) => a.date.localeCompare(b.date));
  const past = list.filter((e) => e.date < today);
  return (
    <div>
      <PageHeader
        title="Events"
actions={!adding && <button className="btn btn-primary" onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> New event</button>}
      />
      {adding && <NewEvent data={data} onDone={() => { setAdding(false); load(); }} />}
      <div className="grid gap-5 lg:grid-cols-2">
        <EventList title="Upcoming" list={upcoming} today={today} empty="No upcoming events" />
        <EventList title="Past" list={past} today={today} empty="No past events" />
      </div>
    </div>
  );
}

function EventList({ title, list, today, empty }: { title: string; list: OwnerEvent[]; today: string; empty: string }) {
  return (
    <div className="card overflow-hidden">
      <div className="card-pad pb-2"><CardHeader title={title} /></div>
      {list.length === 0 ? (
        <EmptyState icon={CalendarDays} title={empty} />
      ) : (
        <div className="divide-y divide-cream-line">
          {list.map((e) => {
            const due = e.date <= today && !e.resultsGiven;
            return (
              <Link key={e.id} href={`/events/${encodeURIComponent(e.id)}`} className="flex items-center gap-3 px-5 py-3 hover:bg-cream-soft/60">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold">{e.title}</div>
                  <div className="truncate text-[13px] text-ink-muted">{[kindLabel(e.kind), e.date === today ? 'Today' : formatDate(e.date, { year: true }), `${e.studentIds.length} taking part`].join(' · ')}</div>
                </div>
                {e.resultsGiven ? <span className="pill pill-green">Results in</span> : due ? <span className="pill pill-danger">Add results</span> : null}
                <ChevronRight className="h-4 w-4 text-ink-faint" />
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

function NewEvent({ data, onDone }: { data: OwnerData; onDone: () => void }) {
  const toast = useToast();
  const r = rosterOf(data);
  const [kind, setKind] = useState('recital');
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(addDays(data.today, 7));
  const [place, setPlace] = useState('');
  const [batchIds, setBatchIds] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const studentIds = useMemo(() => r.active.filter((s) => batchIds.has(s.batchId)).map((s) => s.id), [r.active, batchIds]);
  const toggle = (id: string) => setBatchIds((cur) => { const n = new Set(cur); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!title.trim()) return setError('Give the event a name.');
    if (!studentIds.length) return setError('Choose which batches take part.');
    setBusy(true);
    try {
      await appApi('/api/app/owner/events', { body: { action: 'create', kind, title: title.trim(), date, place: place.trim(), studentIds } });
      toast('Event added. Parents are told.', 'success');
      onDone();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card card-pad mb-5" onSubmit={save}>
      <CardHeader title="New event" action={<button type="button" className="btn btn-ghost btn-sm" onClick={onDone}>Cancel</button>} />
      <div className="mt-4 space-y-4">
        <div><span className="label">Type</span><Chips value={kind} options={EVENT_KINDS} onChange={setKind} /></div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Name" className="sm:col-span-2"><input className="input" maxLength={100} placeholder="e.g. Annual dance recital, Yellow belt grading" value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
          <Field label="Date"><input className="input" type="date" min={data.today} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        </div>
        <Field label="Place (optional)"><input className="input" maxLength={100} placeholder="e.g. Town hall, our academy" value={place} onChange={(e) => setPlace(e.target.value)} /></Field>
        <div>
          <span className="label">Who takes part</span>
          <div className="flex flex-wrap gap-2">
            {r.batches.map((b) => (
              <button key={b.id} type="button" onClick={() => toggle(b.id)} className={`rounded-full border px-3.5 py-1.5 text-[13px] font-medium ${batchIds.has(b.id) ? 'border-brand bg-brand text-white' : 'border-cream-line bg-white hover:border-ink/30'}`}>
                {r.batchName(b)}
              </button>
            ))}
          </div>
          <p className="mt-2 text-[13px] text-ink-muted">{studentIds.length ? `${studentIds.length} students. Their parents get a notification.` : 'Click the batches that take part.'}</p>
        </div>
        {error && <p className="text-sm text-danger">{error}</p>}
        <button className="btn btn-primary" disabled={busy}>{busy ? 'Adding…' : 'Add event'}</button>
      </div>
    </form>
  );
}

/** One event: who takes part, and (on or after the day) each child's result → certificates. */
export function EventDetailView({ id }: { id: string }) {
  const toast = useToast();
  const router = useRouter();
  const { data, error: dataError } = useOwnerData();
  const { list, error } = useEvents(Boolean(data));
  const ev = list?.find((x) => x.id === id) ?? null;
  const [results, setResults] = useState<Record<string, string> | null>(null);
  const [busy, setBusy] = useState(false);
  if (!data || !list) return <div className={`card card-pad text-sm ${dataError || error ? 'text-danger' : 'text-ink-muted'}`}>{dataError || error || 'Loading…'}</div>;
  if (!ev) return <div className="card card-pad text-sm text-danger">Event not found.</div>;
  const res = results ?? ev.results ?? {};
  const r = rosterOf(data);
  const people = ev.studentIds.map((sid) => r.studentById.get(sid)).filter((p): p is Stu => Boolean(p)).sort((a, b) => a.name.localeCompare(b.name));
  const canResult = ev.date <= data.today;
  const filled = people.filter((p) => res[p.id]).length;

  async function save() {
    setBusy(true);
    try {
      const out = await appApi<{ certificates: number }>('/api/app/owner/events', { body: { action: 'results', id: ev!.id, results: res } });
      toast(`Results saved. ${out.certificates} certificate${out.certificates === 1 ? '' : 's'} sent to parents.`, 'success');
      router.push('/events');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (!window.confirm(`Delete this event?\n\n${ev!.title}`)) return;
    await appApi('/api/app/owner/events', { body: { action: 'delete', id: ev!.id } }).catch((err) => toast((err as Error).message, 'error'));
    router.push('/events');
  }

  return (
    <div>
      <PageHeader
        title={ev.title}
        description={[kindLabel(ev.kind), ev.date === data.today ? 'Today' : formatDate(ev.date, { year: true, weekday: true }), ev.place, `${people.length} taking part`].filter(Boolean).join(' · ')}
        back={{ href: '/events', label: 'Events' }}
        actions={<button className="btn btn-ghost text-danger" onClick={remove}><Trash2 className="h-4 w-4" /> Delete event</button>}
      />
      <div className="card overflow-hidden">
        <div className="card-pad pb-2">
          <CardHeader
            title={canResult ? 'Results' : 'Taking part'}
            sub={canResult ? `${filled} of ${people.length} chosen. Everyone except “Absent” gets a certificate.` : `Results can be added from ${formatDate(ev.date, { year: true })}.`}
            action={canResult && people.length > 0 && <button className="btn btn-ghost btn-sm" onClick={() => setResults(Object.fromEntries(people.map((p) => [p.id, res[p.id] ?? 'Participated'])))}>Everyone “Participated”</button>}
          />
        </div>
        {people.length === 0 ? (
          <EmptyState icon={CalendarDays} title="Nobody taking part" />
        ) : (
          <div className="divide-y divide-cream-line">
            {people.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
                <span className="min-w-[160px] flex-1 text-sm font-semibold">{p.name}</span>
                {canResult ? (
                  <div className="flex flex-wrap gap-1.5">
                    {RESULTS.map((x) => (
                      <button key={x} type="button" onClick={() => setResults({ ...res, [p.id]: x })} className={`rounded-full border px-2.5 py-1 text-[12px] font-medium ${res[p.id] === x ? 'border-brand bg-brand text-white' : 'border-cream-line hover:border-ink/30'}`}>
                        {x}
                      </button>
                    ))}
                  </div>
                ) : (
                  <span className="text-[13px] text-ink-muted">{r.batchById.get(p.batchId)?.name ?? ''}</span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
      {canResult && people.length > 0 && (
        <button className="btn btn-primary mt-4" disabled={!filled || busy} onClick={save}>
          <Award className="h-4 w-4" /> {busy ? 'Saving…' : ev.resultsGiven ? 'Update results' : 'Save results & send certificates'}
        </button>
      )}
    </div>
  );
}
