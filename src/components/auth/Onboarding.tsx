'use client';

import { Check, Loader2, Plus, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Field } from '@/components/ui/primitives';
import { uid } from '@/lib/format';
import { createEmptyCenter } from '@/lib/seed';
import { diffData, type ServerData } from '@/lib/sync';
import { LEVEL_SYSTEMS } from '@/lib/terms';
import { GROUPS, wordsFor, type ActivityKey } from '@/lib/activities';
import type { ClassLevel, Subject } from '@/lib/types';
import { AuthShell, SubmitButton } from './AuthShell';

const COMMON_SUBJECTS = ['Mathematics', 'Science', 'English', 'Physics', 'Chemistry', 'Biology', 'Social Science', 'Computer Science', 'Accountancy', 'Hindi'];
// United States: the usual K-12 subjects.
const US_SUBJECTS = ['Math', 'English Language Arts', 'Reading', 'Writing', 'Science', 'Social Studies', 'Algebra', 'Geometry', 'SAT / ACT prep', 'Spanish', 'Computer Science'];

const chip = (on: boolean) =>
  `pill border px-3 py-1.5 text-[13px] ${on ? 'border-brand bg-brand text-white' : 'border-ink/15 bg-white text-ink-soft hover:border-ink/30'}`;

/**
 * First-run setup for a brand-new account: the center's details, how it names its classes, which
 * classes and subjects it teaches. Everything else starts empty.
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

  const levels = useMemo(() => {
    const out: number[] = [];
    for (let n = Math.min(from, to); n <= Math.max(from, to); n++) out.push(n);
    return out;
  }, [from, to]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!center.trim()) return setError('Enter your center’s name.');
    if (phone && phone.replace(/\D/g, '').length < 7) return setError('Check the phone number.');
    if (picked.size === 0) return setError('Tick what your academy teaches.');
    if (picked.has('other') && !other.trim()) return setError('Type what you teach under “Other”.');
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

  return (
    <AuthShell title="Set up your" accent="center" sub="Two minutes. You can change all of this later in Settings." wide>
      <form onSubmit={submit} className="space-y-6" noValidate>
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
        </section>

        {countries.length > 0 && (
          <Field label="Country" hint="Sets your currency, time zone and phone format">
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

        <section>
          <span className="label">What does your academy teach?</span>
          <p className="mb-2 text-[13px] text-ink-muted">Tick one or more. The app uses the right words for you: belts for karate, levels for football, marks for tuition.</p>
          {GROUPS.map((g) => (
            <div key={g.title} className="mb-2">
              <span className="text-[12px] font-medium text-ink-muted">{g.title}</span>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {g.items
                  .map((i) => {
                    const on = picked.has(i.key);
                    return (
                      <button
                        key={i.key}
                        type="button"
                        aria-pressed={on}
                        className={chip(on)}
                        onClick={() =>
                          setPicked((p) => {
                            // A school is on its own; any other pick takes "School" off.
                            const n = new Set(i.key === 'school' || p.has('school') ? [] : p);
                            if (on) n.delete(i.key);
                            else n.add(i.key);
                            return n;
                          })
                        }
                      >
                        {on && <Check className="h-3 w-3" strokeWidth={2.6} />}
                        {i.label}
                      </button>
                    );
                  })}
              </div>
            </div>
          ))}
          {picked.has('other') && <input className="input mt-2" value={other} onChange={(e) => setOther(e.target.value)} placeholder="What do you teach? e.g. Robotics" />}
          {isSchool && <p className="mt-2 text-[12px] text-ink-muted">Next you’ll set up your grades or classes, sections, subjects and sports.</p>}
        </section>

        {usesMarks && (
        <>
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
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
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

        <section>
          <span className="label">Subjects you teach</span>
          <div className="flex flex-wrap gap-1.5">
            {[...(country === 'US' ? US_SUBJECTS : COMMON_SUBJECTS), ...subjects.filter((s) => !(country === 'US' ? US_SUBJECTS : COMMON_SUBJECTS).includes(s))].map((s) => {
              const on = subjects.includes(s);
              return (
                <button key={s} type="button" aria-pressed={on} className={chip(on)} onClick={() => setSubjects((l) => (on ? l.filter((x) => x !== s) : [...l, s]))}>
                  {on && <Check className="h-3 w-3" strokeWidth={2.6} />}
                  {s}
                </button>
              );
            })}
          </div>
          <div className="mt-2 flex gap-2">
            <input
              className="input h-9 py-1 text-[13px]"
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                const v = custom.trim();
                if (v && !subjects.includes(v)) setSubjects((l) => [...l, v]);
                setCustom('');
              }}
              placeholder="Another subject, e.g. Abacus"
            />
            <button
              type="button"
              className="btn-ghost btn-sm"
              onClick={() => {
                const v = custom.trim();
                if (v && !subjects.includes(v)) setSubjects((l) => [...l, v]);
                setCustom('');
              }}
            >
              <Plus className="h-4 w-4" strokeWidth={2} />
              Add
            </button>
          </div>
        </section>
        </>
        )}

        {error && (
          <p className="flex items-center gap-1.5 text-[13px] font-medium text-danger">
            <X className="h-4 w-4" strokeWidth={2} />
            {error}
          </p>
        )}
        <SubmitButton busy={busy}>Create my center</SubmitButton>
      </form>
    </AuthShell>
  );
}
