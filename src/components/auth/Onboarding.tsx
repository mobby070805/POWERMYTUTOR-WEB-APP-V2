'use client';

import { ArrowLeft, ArrowRight, Check, Loader2, Pencil, Plus, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Field } from '@/components/ui/primitives';
import { uid } from '@/lib/format';
import { createEmptyCenter } from '@/lib/seed';
import { diffData, type ServerData } from '@/lib/sync';
import { LEVEL_SYSTEMS } from '@/lib/terms';
import { GROUPS, ICON, LABEL, wordsFor, type ActivityKey } from '@/lib/activities';
import type { ClassLevel, Subject } from '@/lib/types';
import { AuthShell } from './AuthShell';

const COMMON_SUBJECTS = ['Mathematics', 'Science', 'English', 'Physics', 'Chemistry', 'Biology', 'Social Science', 'Computer Science', 'Accountancy', 'Hindi'];
// United States: the usual K-12 subjects.
const US_SUBJECTS = ['Math', 'English Language Arts', 'Reading', 'Writing', 'Science', 'Social Studies', 'Algebra', 'Geometry', 'SAT / ACT prep', 'Spanish', 'Computer Science'];

const chip = (on: boolean) =>
  `pill border px-3 py-1.5 text-[13px] ${on ? 'border-brand bg-brand text-white' : 'border-ink/15 bg-white text-ink-soft hover:border-ink/30'}`;

type StepKey = 'academy' | 'teach' | 'classes' | 'subjects' | 'done';

const HEAD: Record<StepKey, { title: string; accent: string; sub: string }> = {
  academy: { title: 'Let’s set up your', accent: 'center', sub: 'About two minutes. You can change all of this later in Settings.' },
  teach: { title: 'What do you', accent: 'teach?', sub: 'Tick one or more. The app uses the right words for you.' },
  classes: { title: 'Your', accent: 'classes', sub: 'Which classes do you teach?' },
  subjects: { title: 'Your', accent: 'subjects', sub: 'Pick the subjects you teach. Add any that are missing.' },
  done: { title: 'You’re all', accent: 'set', sub: 'Check your details, then create your center.' },
};

const STEP_NAME: Record<StepKey, string> = { academy: 'Your center', teach: 'What you teach', classes: 'Classes', subjects: 'Subjects', done: 'Finish' };

/**
 * First-run setup for a brand-new account, one short step at a time: the center's details, what it
 * teaches, then (only for academies that use marks) its classes and subjects, and a last check.
 * Everything else starts empty.
 */
export function Onboarding() {
  const [ready, setReady] = useState(false);
  const [ownerName, setOwnerName] = useState('');
  const [center, setCenter] = useState('');
  const [city, setCity] = useState('');
  const [phone, setPhone] = useState('');
  const [systemId, setSystemId] = useState(LEVEL_SYSTEMS[0].id);
  const system = LEVEL_SYSTEMS.find((s) => s.id === systemId) ?? LEVEL_SYSTEMS[0];
  const [from, setFrom] = useState(6);
  const [to, setTo] = useState(10);
  const [subjects, setSubjects] = useState<string[]>(['Mathematics', 'Science']);
  const [custom, setCustom] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // Same questions as the phone app's first setup: the country, and what the academy teaches.
  const [countries, setCountries] = useState<{ code: string; name: string; zones: string[]; dial: string }[]>([]);
  const [country, setCountry] = useState('IN');
  const [picked, setPicked] = useState<Set<ActivityKey>>(new Set());
  const [other, setOther] = useState('');
  const isSchool = picked.has('school');
  // A school gets its classes, sections and subjects from School setup, not from here.
  const usesMarks = !isSchool && [...picked].some((k) => wordsFor(k).marks);
  // Until they pick, show the longer path; activity-only academies then drop to three steps.
  const steps: StepKey[] = usesMarks || picked.size === 0 ? ['academy', 'teach', 'classes', 'subjects', 'done'] : ['academy', 'teach', 'done'];
  const [stepKey, setStepKey] = useState<StepKey>('academy');
  const index = Math.max(0, steps.indexOf(stepKey));
  const top = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch('/api/app/countries').then((r) => r.json()).then((r: { countries: typeof countries }) => setCountries(r.countries)).catch(() => undefined);
  }, []);

  // Signed out → log in; already set up → straight to the dashboard.
  useEffect(() => {
    fetch('/api/data', { cache: 'no-store' })
      .then(async (r) => {
        if (r.status === 401) return window.location.replace('/login?next=/onboarding');
        if (r.status === 403) {
          const { gate } = (await r.json()) as { gate?: string };
          return window.location.replace(gate === 'verify' ? '/verify-email' : '/billing');
        }
        const s = (await r.json()) as ServerData;
        if ((s.collections.centers ?? []).length) return window.location.replace('/dashboard');
        setOwnerName(s.user.name);
        setReady(true);
      })
      .catch(() => setReady(true));
  }, []);

  // A message goes away as soon as they change what it was about.
  useEffect(() => setError(''), [center, phone, other]);

  const levels = useMemo(() => {
    const out: number[] = [];
    for (let n = Math.min(from, to); n <= Math.max(from, to); n++) out.push(n);
    return out;
  }, [from, to]);

  /** What is wrong with a step, if anything. */
  function problem(k: StepKey): string {
    if (k === 'academy') {
      if (!center.trim()) return 'Enter your center’s name.';
      if (phone && phone.replace(/\D/g, '').length < 7) return 'Check the phone number.';
    }
    if (k === 'teach') {
      if (picked.size === 0) return 'Tick what your academy teaches.';
      if (picked.has('other') && !other.trim()) return 'Type what you teach under “Other”.';
    }
    return '';
  }

  function go(k: StepKey) {
    setError('');
    setStepKey(k);
    top.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  function next() {
    const p = problem(stepKey);
    if (p) return setError(p);
    const n = steps[index + 1];
    if (n) go(n);
  }

  function addCustom() {
    const v = custom.trim();
    if (v && !subjects.includes(v)) setSubjects((l) => [...l, v]);
    setCustom('');
  }

  async function submit() {
    for (const k of steps) {
      const p = problem(k);
      if (p) {
        go(k);
        return setError(p);
      }
    }
    setError('');
    setBusy(true);

    const id = uid('ctr');
    const { center: c, groups } = createEmptyCenter(center.trim(), id);
    c.city = city.trim();
    c.phone = phone.trim();
    c.directorName = ownerName;
    c.levelLabel = system.label;
    c.levelLabelPlural = system.plural;
    const classes: ClassLevel[] = (usesMarks ? levels : []).map((n, i) => ({ id: uid('cls'), centerId: id, name: system.nameFor(n), description: '', order: i + 1 }));
    const subjectRows: Subject[] = (usesMarks ? subjects : []).map((name) => ({
      id: uid('sub'),
      centerId: id,
      name,
      code: name.replace(/[^A-Za-z]/g, '').slice(0, 4).toUpperCase() || 'SUB',
      description: '',
    }));
    const ops = diffData(null, { centers: [c], groups, classes, subjects: subjectRows });
    try {
      const res = await fetch('/api/data/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ops, workspaceName: c.name }),
      });
      if (res.status === 401) return window.location.replace('/login?next=/onboarding');
      if (!res.ok) throw new Error();
      const post = (body: unknown) =>
        fetch('/api/app/owner/academy', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      // What the academy teaches: the phone app then skips its own first setup.
      await post({ action: 'activities', activities: [...picked], other: other.trim() });
      const cn = countries.find((x) => x.code === country);
      if (cn && country !== 'IN') {
        await fetch('/api/app/owner/region', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'region', country, timeZone: cn.zones[0] }) });
      }
      window.location.replace(isSchool ? '/school-setup' : '/dashboard');
    } catch {
      setError('Couldn’t save. Check your connection and try again.');
      setBusy(false);
    }
  }

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-cream-soft text-sm text-ink-muted">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Getting things ready…
      </div>
    );
  }

  const head = HEAD[stepKey];
  const last = stepKey === 'done';
  const subjectList = country === 'US' ? US_SUBJECTS : COMMON_SUBJECTS;
  const teaches = [...picked].map((k) => (k === 'other' && other.trim() ? other.trim() : LABEL[k]));
  // The word the app will use to track progress, e.g. Belts for karate, Levels for football.
  const progressWords = [...new Set([...picked].filter((k) => !wordsFor(k).marks).map((k) => wordsFor(k).progress))];

  return (
    <AuthShell title={head.title} accent={head.accent} sub={head.sub} wide>
      <div ref={top} className="scroll-mt-6" />
      {/* Progress */}
      <div className="mb-6">
        <div className="mb-2 flex items-center justify-between text-[12px] font-medium">
          <span className="text-brand">
            Step {index + 1} of {steps.length}
          </span>
          <span className="text-ink-muted">{STEP_NAME[stepKey]}</span>
        </div>
        <div className="flex gap-1.5" aria-hidden>
          {steps.map((k, i) => (
            <span key={k} className={`h-1.5 flex-1 rounded-full transition-colors duration-300 ${i <= index ? 'bg-brand' : 'bg-ink/10'}`} />
          ))}
        </div>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (last) void submit();
          else next();
        }}
        className="space-y-6"
        noValidate
      >
        {stepKey === 'academy' && (
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Center name" className="sm:col-span-2">
              <input autoFocus className="input" value={center} onChange={(e) => setCenter(e.target.value)} placeholder="e.g. Bright Minds Tuition" />
            </Field>
            <Field label="City">
              <input className="input" value={city} onChange={(e) => setCity(e.target.value)} placeholder="e.g. Chennai" />
            </Field>
            <Field label="Center phone" hint="Printed on invoices and report cards">
              <input className="input" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98xxx xxxxx" />
            </Field>
            {countries.length > 0 && (
              <Field label="Country" hint="Sets your currency, time zone and phone format" className="sm:col-span-2">
                <select
                  className="select"
                  value={country}
                  onChange={(e) => {
                    const c = e.target.value;
                    // US: "Grade 1–12" and the usual US subjects; back to India's defaults otherwise.
                    if ((c === 'US') !== (country === 'US')) {
                      setSystemId(c === 'US' ? 'grade' : LEVEL_SYSTEMS[0].id);
                      setSubjects(c === 'US' ? ['Math', 'English Language Arts'] : ['Mathematics', 'Science']);
                    }
                    setCountry(c);
                  }}
                >
                  {countries.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </Field>
            )}
          </section>
        )}

        {stepKey === 'teach' && (
          <section>
            {GROUPS.map((g) => (
              <div key={g.title} className="mb-4 last:mb-0">
                <span className="text-[12px] font-semibold uppercase tracking-wide text-ink-muted">{g.title}</span>
                <div className="mt-2 flex flex-wrap gap-2">
                  {g.items.map((i) => {
                    const on = picked.has(i.key);
                    const Icon = ICON[i.key];
                    return (
                      <button
                        key={i.key}
                        type="button"
                        aria-pressed={on}
                        className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-medium transition ${
                          on ? 'border-brand bg-brand text-white' : 'border-ink/10 bg-white text-ink-soft hover:border-brand/40 hover:text-ink'
                        }`}
                        onClick={() => {
                          setError('');
                          setPicked((p) => {
                            // A school is on its own; any other pick takes "School" off.
                            const n = new Set(i.key === 'school' || p.has('school') ? [] : p);
                            if (on) n.delete(i.key);
                            else n.add(i.key);
                            return n;
                          });
                        }}
                      >
                        {on ? <Check className="h-4 w-4" strokeWidth={2.6} /> : <Icon className="h-4 w-4 text-brand" />}
                        {i.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
            {picked.has('other') && <input autoFocus className="input mt-3" value={other} onChange={(e) => setOther(e.target.value)} placeholder="What do you teach? e.g. Robotics" />}
            {isSchool && <p className="mt-3 text-[13px] text-ink-muted">After this you’ll set up your grades or classes, sections, subjects and sports.</p>}
          </section>
        )}

        {stepKey === 'classes' && (
          <section>
            <span className="label">How do you name classes?</span>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {LEVEL_SYSTEMS.map((s) => {
                const on = s.id === systemId;
                return (
                  <button
                    key={s.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => {
                      setSystemId(s.id);
                      setTo((t) => Math.min(t, s.max));
                      setFrom((f) => Math.min(f, s.max));
                    }}
                    className={`rounded-2xl border p-3 text-left transition ${on ? 'border-brand bg-brand text-white' : 'border-ink/10 bg-white hover:border-ink/30'}`}
                  >
                    <span className="block text-sm font-semibold">{s.nameFor(8)}</span>
                    <span className={`mt-0.5 block text-[11px] leading-snug ${on ? 'text-white/70' : 'text-ink-muted'}`}>{s.where}</span>
                  </button>
                );
              })}
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-2 text-sm">
              <span className="text-ink-soft">We teach</span>
              <select className="select w-auto py-1.5" value={from} onChange={(e) => setFrom(Number(e.target.value))} aria-label="From">
                {Array.from({ length: system.max }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    {system.nameFor(n)}
                  </option>
                ))}
              </select>
              <span className="text-ink-soft">to</span>
              <select className="select w-auto py-1.5" value={to} onChange={(e) => setTo(Number(e.target.value))} aria-label="To">
                {Array.from({ length: system.max }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    {system.nameFor(n)}
                  </option>
                ))}
              </select>
              <span className="text-[13px] text-ink-muted">
                · {levels.length} {levels.length === 1 ? system.label.toLowerCase() : system.plural.toLowerCase()}
              </span>
            </div>
          </section>
        )}

        {stepKey === 'subjects' && (
          <section>
            <div className="flex flex-wrap gap-1.5">
              {[...subjectList, ...subjects.filter((s) => !subjectList.includes(s))].map((s) => {
                const on = subjects.includes(s);
                return (
                  <button key={s} type="button" aria-pressed={on} className={chip(on)} onClick={() => setSubjects((l) => (on ? l.filter((x) => x !== s) : [...l, s]))}>
                    {on && <Check className="h-3 w-3" strokeWidth={2.6} />}
                    {s}
                  </button>
                );
              })}
            </div>
            <div className="mt-3 flex gap-2">
              <input
                className="input h-9 py-1 text-[13px]"
                value={custom}
                onChange={(e) => setCustom(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter') return;
                  e.preventDefault();
                  addCustom();
                }}
                placeholder="Another subject, e.g. Abacus"
              />
              <button type="button" className="btn-ghost btn-sm" onClick={addCustom}>
                <Plus className="h-4 w-4" strokeWidth={2} />
                Add
              </button>
            </div>
          </section>
        )}

        {stepKey === 'done' && (
          <section className="divide-y divide-ink/[0.07] rounded-2xl border border-ink/10">
            <Row label="Center" onEdit={() => go('academy')}>
              <span className="font-semibold">{center.trim()}</span>
              {(city.trim() || countries.find((x) => x.code === country)) && (
                <span className="block text-[13px] text-ink-muted">
                  {[city.trim(), countries.find((x) => x.code === country)?.name].filter(Boolean).join(', ')}
                  {phone.trim() && ` · ${phone.trim()}`}
                </span>
              )}
            </Row>
            <Row label="Teaches" onEdit={() => go('teach')}>
              {teaches.join(', ')}
              {progressWords.length > 0 && <span className="block text-[13px] text-ink-muted">Progress tracked as {progressWords.join(' and ').toLowerCase()}</span>}
            </Row>
            {usesMarks && (
              <Row label={system.plural} onEdit={() => go('classes')}>
                {levels.length === 1 ? system.nameFor(levels[0]) : `${system.nameFor(levels[0])} to ${system.nameFor(levels[levels.length - 1])}`}
                <span className="text-ink-muted"> · {levels.length}</span>
              </Row>
            )}
            {usesMarks && (
              <Row label="Subjects" onEdit={() => go('subjects')}>
                {subjects.length ? subjects.join(', ') : <span className="text-ink-muted">None yet, add them later</span>}
              </Row>
            )}
            {isSchool && (
              <Row label="Next">
                <span className="text-ink-muted">Grades, sections, subjects and sports</span>
              </Row>
            )}
          </section>
        )}

        {error && (
          <p className="flex items-center gap-1.5 text-[13px] font-medium text-danger">
            <X className="h-4 w-4" strokeWidth={2} />
            {error}
          </p>
        )}

        <div className="flex items-center gap-3 pt-1">
          {index > 0 && (
            <button type="button" className="btn-ghost py-2.5" onClick={() => go(steps[index - 1])} disabled={busy}>
              <ArrowLeft className="h-4 w-4" strokeWidth={2} />
              Back
            </button>
          )}
          <button type="submit" className="btn-primary ml-auto flex-1 py-2.5 sm:flex-none sm:px-8" disabled={busy}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {last ? 'Create my center' : 'Next'}
            {!last && <ArrowRight className="h-4 w-4" strokeWidth={2} />}
          </button>
        </div>
      </form>
    </AuthShell>
  );
}

function Row({ label, onEdit, children }: { label: string; onEdit?: () => void; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 px-4 py-3.5">
      <span className="w-24 shrink-0 pt-0.5 text-[12px] font-medium text-ink-muted">{label}</span>
      <div className="min-w-0 flex-1 text-sm text-ink">{children}</div>
      {onEdit && (
        <button type="button" onClick={onEdit} className="flex shrink-0 items-center gap-1 text-[12px] font-medium text-brand hover:underline">
          <Pencil className="h-3 w-3" strokeWidth={2} />
          Edit
        </button>
      )}
    </div>
  );
}
