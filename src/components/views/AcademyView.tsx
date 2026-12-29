'use client';

import Link from 'next/link';
import { ArrowLeft, Check, ChevronRight, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { CardHeader, Field, PageHeader } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';
import { GROUPS, ICON, LABEL, wordsFor, type AcademyInfo, type ActivityKey, type Level } from '@/lib/activities';
import { appApi, forgetAcademyMode, useOwnerData } from '@/lib/appApi';

const ACADEMY_API = '/api/app/owner/academy';

function useAcademy(ready: boolean) {
  const [info, setInfo] = useState<AcademyInfo | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => appApi<AcademyInfo>(ACADEMY_API).then(setInfo).catch((e) => setError((e as Error).message)), []);
  useEffect(() => {
    if (ready) load();
  }, [ready, load]);
  return { info, error, load };
}

/** Same as the phone app's "Academy setup": what we teach, which batch is which, and the level lists. */
export function AcademyView() {
  const { me, data, error: dataError } = useOwnerData();
  const { info, error, load } = useAcademy(Boolean(me));
  if (!info || !data) return <div className={`card card-pad text-sm ${dataError || error ? 'text-danger' : 'text-ink-muted'}`}>{dataError || error || 'Loading…'}</div>;
  const batches = (data.collections.batches ?? []) as { id: string; name: string; classId?: string }[];
  const classes = new Map(((data.collections.classes ?? []) as { id: string; name: string }[]).map((c) => [c.id, c.name]));
  const levelActs = info.academy.activities.filter((a) => !wordsFor(a).marks);
  return (
    <div>
      <PageHeader title="Academy setup"/>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Activities key={JSON.stringify(info.academy)} info={info} reload={load} />
        <div className="space-y-5">
          {info.academy.activities.length > 1 && (
            <BatchTags
              key={JSON.stringify(info.batchActivity)}
              info={info}
              batches={batches.map((b) => ({ id: b.id, name: [b.classId ? classes.get(b.classId) : '', b.name].filter(Boolean).join(' · ') }))}
              reload={load}
            />
          )}
          <div className="card overflow-hidden">
            <div className="card-pad pb-2"><CardHeader title="Level lists" /></div>
            {levelActs.length === 0 ? (
              <p className="px-5 pb-5 text-sm text-ink-muted">No level lists for marks-based activities.</p>
            ) : (
              <div className="divide-y divide-cream-line">
                {levelActs.map((a) => {
                  const Icon = ICON[a];
                  const lv = info.levels[a] ?? [];
                  return (
                    <Link key={a} href={`/academy/levels/${a}`} className="flex items-center gap-3 px-5 py-3 hover:bg-cream-soft">
                      <Icon className="h-5 w-5 text-brand" />
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold">{a === 'other' ? info.academy.other || 'Other' : LABEL[a]}</div>
                        <div className="truncate text-[13px] text-ink-muted">{lv.length} {wordsFor(a).level.toLowerCase()}s · {lv.map((l) => l.name).join(', ')}</div>
                      </div>
                      <ChevronRight className="h-4 w-4 text-ink-muted" />
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Activities({ info, reload }: { info: AcademyInfo; reload: () => Promise<void> }) {
  const toast = useToast();
  const [picked, setPicked] = useState<Set<ActivityKey>>(new Set(info.academy.activities));
  const [other, setOther] = useState(info.academy.other);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const isSchool = info.academy.activities.includes('school');
  const groups = useMemo(() => {
    const n = q.trim().toLowerCase();
    return GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => !n || i.label.toLowerCase().includes(n)) })).filter((g) => g.items.length);
  }, [q]);
  const toggle = (k: ActivityKey) =>
    setPicked((cur) => {
      const nx = new Set(cur);
      if (nx.has(k)) nx.delete(k);
      else nx.add(k);
      return nx;
    });
  const changed = JSON.stringify([...picked].sort()) !== JSON.stringify([...info.academy.activities].sort()) || (picked.has('other') && other.trim() !== info.academy.other);

  async function save() {
    setError('');
    if (!picked.size) return setError('Choose at least one activity.');
    if (picked.has('other') && !other.trim()) return setError('Type what “Other” is, e.g. Robotics.');
    setBusy(true);
    try {
      await appApi(ACADEMY_API, { body: { action: 'activities', activities: [...picked], other: other.trim() } });
      forgetAcademyMode();
      toast('Saved', 'success');
      await reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card card-pad h-fit">
      <CardHeader title="What does your academy teach?" />
      <input className="input mb-4" placeholder="Search, e.g. karate" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="space-y-4">
        {groups.map((g) => (
          <div key={g.title}>
            <div className="label">{g.title}</div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {g.items.map((i) => {
                const on = picked.has(i.key);
                const lock = i.key === 'school';
                const Icon = i.icon;
                return (
                  <button
                    key={i.key}
                    type="button"
                    title={lock ? 'Open School setup' : undefined}
                    onClick={() => (lock ? window.location.assign('/school-setup') : toggle(i.key))}
                    className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-60 ${on ? 'border-brand bg-brand/10 text-brand' : 'border-cream-line bg-white hover:border-brand/50'}`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="flex-1 truncate">{i.label}</span>
                    {on && <Check className="h-4 w-4 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      {picked.has('other') && (
        <div className="mt-4">
          <Field label="What is “Other”?"><input className="input" maxLength={40} placeholder="e.g. Robotics" value={other} onChange={(e) => setOther(e.target.value)} /></Field>
        </div>
      )}
      {isSchool && (
        <p className="mt-3 text-[13px] text-ink-muted">
          This is a school.{' '}
          <Link href="/school-setup" className="font-medium text-brand hover:underline">Edit school setup</Link>{' '}
          to add classes, sections, subjects or sports.
        </p>
      )}
      {error && <p className="mt-3 text-sm text-danger">{error}</p>}
      <button type="button" className="btn btn-primary mt-4 w-full" disabled={!changed || busy} onClick={save}>
        <Check className="h-4 w-4" /> {busy ? 'Saving…' : 'Save'}
      </button>
    </div>
  );
}

function BatchTags({ info, batches, reload }: { info: AcademyInfo; batches: { id: string; name: string }[]; reload: () => Promise<void> }) {
  const toast = useToast();
  const [tags, setTags] = useState<Record<string, ActivityKey>>(info.batchActivity);
  const [busy, setBusy] = useState(false);
  const changed = JSON.stringify(tags) !== JSON.stringify(info.batchActivity);
  async function save() {
    setBusy(true);
    try {
      await appApi(ACADEMY_API, { body: { action: 'tag', tags } });
      forgetAcademyMode();
      toast('Saved', 'success');
      await reload();
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="card overflow-hidden">
      <div className="card-pad pb-2">
        <CardHeader title="Which batch is which?" />
        <p className="text-[13px] text-ink-muted">Choose the activity for each batch.</p>
      </div>
      {batches.length === 0 ? (
        <p className="px-5 pb-5 text-sm text-ink-muted">No batches yet.</p>
      ) : (
        <div className="divide-y divide-cream-line">
          {batches.map((b) => (
            <div key={b.id} className="flex items-center gap-3 px-5 py-2.5">
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{b.name}</span>
              <select className="select w-40" value={tags[b.id] ?? ''} onChange={(e) => setTags((t) => ({ ...t, [b.id]: e.target.value as ActivityKey }))}>
                {!tags[b.id] && <option value="">Choose</option>}
                {info.academy.activities.map((a) => <option key={a} value={a}>{a === 'other' ? info.academy.other || 'Other' : LABEL[a]}</option>)}
              </select>
            </div>
          ))}
        </div>
      )}
      <div className="card-pad pt-3">
        <button type="button" className="btn btn-primary w-full" disabled={!changed || busy} onClick={save}><Check className="h-4 w-4" /> {busy ? 'Saving…' : 'Save'}</button>
      </div>
    </div>
  );
}

/** Level list page for one activity (/academy/levels/[activity]). */
export function AcademyLevelsView({ activity }: { activity: string }) {
  const toast = useToast();
  const { me } = useOwnerData();
  const { info, error, load } = useAcademy(Boolean(me));
  if (!info) return <div className={`card card-pad text-sm ${error ? 'text-danger' : 'text-ink-muted'}`}>{error || 'Loading…'}</div>;
  const act = activity as ActivityKey;
  if (!info.academy.activities.includes(act) || wordsFor(act).marks) return <div className="card card-pad text-sm text-ink-muted">This activity has no level list. <Link className="text-brand underline" href="/academy">Back</Link></div>;
  const name = act === 'other' ? info.academy.other || 'Other' : LABEL[act];
  return (
    <div>
      <Link href="/academy" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink"><ArrowLeft className="h-4 w-4" /> Academy setup</Link>
      <PageHeader title={`${name}: ${wordsFor(act).progress.toLowerCase()}`} />
      <LevelsEditor
        key={JSON.stringify(info.levels[act] ?? [])}
        word={wordsFor(act).level}
        levels={info.levels[act] ?? []}
        onSave={async (levels) => {
          await appApi(ACADEMY_API, { body: { action: 'levels', activity: act, levels } });
          toast('Saved', 'success');
          await load();
        }}
        onReset={async () => {
          if (!window.confirm(`Reset to the default ${name} list? Your changes will be removed.`)) return;
          await appApi(ACADEMY_API, { body: { action: 'reset-levels', activity: act } });
          toast('Back to the ready-made list', 'info');
          await load();
        }}
      />
    </div>
  );
}

interface Draft { key: number; name: string; skills: string[] }

/** Edit a list of levels (or belts/grades), each with its skills. Shared by academy setup and sports teams. */
export function LevelsEditor({ word, levels, onSave, onReset }: { word: string; levels: Level[]; onSave: (l: { name: string; skills: string[] }[]) => Promise<void>; onReset?: () => Promise<void> }) {
  const [list, setList] = useState<Draft[]>(() => levels.map((l, i) => ({ key: i, name: l.name, skills: l.skills.map((s) => s.name) })));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const next = () => Math.max(0, ...list.map((l) => l.key)) + 1;
  const upd = (key: number, f: (d: Draft) => Draft) => setList((L) => L.map((l) => (l.key === key ? f(l) : l)));
  const move = (i: number, d: number) => setList((L) => {
    const j = i + d;
    if (j < 0 || j >= L.length) return L;
    const c = [...L];
    [c[i], c[j]] = [c[j], c[i]];
    return c;
  });

  async function run(f: () => Promise<void>) {
    setError('');
    setBusy(true);
    try {
      await f();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      {list.map((l, i) => (
        <div key={l.key} className="card card-pad">
          <div className="flex items-center gap-2">
            <span className="pill pill-outline">{i + 1}</span>
            <input className="input flex-1" maxLength={60} placeholder={`${word} name, e.g. ${word === 'Belt' ? 'Yellow belt' : 'Beginner'}`} value={l.name} onChange={(e) => upd(l.key, (d) => ({ ...d, name: e.target.value }))} />
            <button type="button" className="icon-btn" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
            <button type="button" className="icon-btn" aria-label="Move down" disabled={i === list.length - 1} onClick={() => move(i, 1)}>↓</button>
            <button type="button" className="icon-btn text-danger" aria-label={`Remove ${l.name || word}`} onClick={() => setList((L) => L.filter((x) => x.key !== l.key))}><Trash2 className="h-4 w-4" /></button>
          </div>
          <div className="mt-3 space-y-2 pl-9">
            {l.skills.map((s, k) => (
              <div key={k} className="flex items-center gap-2">
                <input className="input flex-1" maxLength={80} placeholder="Skill, e.g. Front kick" value={s} onChange={(e) => upd(l.key, (d) => ({ ...d, skills: d.skills.map((x, y) => (y === k ? e.target.value : x)) }))} />
                <button type="button" className="icon-btn" aria-label="Remove skill" onClick={() => upd(l.key, (d) => ({ ...d, skills: d.skills.filter((_, y) => y !== k) }))}><X className="h-4 w-4" /></button>
              </div>
            ))}
            {l.skills.length < 15 && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => upd(l.key, (d) => ({ ...d, skills: [...d.skills, ''] }))}><Plus className="h-4 w-4" /> Add skill</button>
            )}
          </div>
        </div>
      ))}
      {list.length < 20 && (
        <button type="button" className="btn btn-ghost w-full" onClick={() => setList((L) => [...L, { key: next(), name: '', skills: [''] }])}><Plus className="h-4 w-4" /> Add {word.toLowerCase()}</button>
      )}
      {error && <p className="text-sm text-danger">{error}</p>}
      <div className="flex gap-2">
        {onReset && <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => run(onReset)}><RotateCcw className="h-4 w-4" /> Ready-made list</button>}
        <button
          type="button"
          className="btn btn-primary flex-1"
          disabled={busy}
          onClick={() => run(() => onSave(list.map((l) => ({ name: l.name.trim(), skills: l.skills.map((s) => s.trim()).filter(Boolean) })).filter((l) => l.name)))}
        >
          <Check className="h-4 w-4" /> {busy ? 'Saving…' : 'Save'}
        </button>
      </div>
    </div>
  );
}
