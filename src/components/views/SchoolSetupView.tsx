'use client';

import { Check, Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { CardHeader, Field, PageHeader } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';
import { LABEL, type ActivityKey } from '@/lib/activities';
import { appApi } from '@/lib/appApi';
import { US_SCALE_NOTE, region } from '@/lib/region';

/**
 * School setup on the website: the same choices and the same saving as the phone app's
 * School setup (country, board / curriculum, terms, classes and sections, subjects, sports, grades).
 * Saving makes every class, section ("Class 5 · A") and subject; nothing is ever deleted.
 */

type Bands = { A: number; B: number; C: number; D: number };
interface School { country: string; board: string; terms: string[]; classes: string[]; sections: Record<string, number>; subjects: string[]; sports: string[]; gradeBands: Bands }
interface CountryLists { boardLabel: string; boards: string[]; classes: string[]; subjects: string[]; gradeBands: Bands; termSets?: Record<string, string[]> }
interface Options { countries: { name: string; terms: string[] }[]; boards: string[]; classes: string[]; subjects: string[]; pe: string; sports: string[]; gradeBands: Bands; byCountry?: Record<string, CountryLists> }

const API = '/api/app/owner/school';
const LETTERS = 'ABCDEFGHIJ';
const DEFAULT_SUBJECTS = { in: ['English', 'Mathematics', 'Science', 'Social Science'], us: ['English Language Arts', 'Math', 'Science', 'Social Studies'] };

function listsFor(o: Options, country: string): CountryLists & { us: boolean } {
  const c = o.byCountry?.[country];
  return c ? { ...c, us: country === 'United States' } : { boardLabel: 'Board', boards: o.boards, classes: o.classes, subjects: o.subjects, gradeBands: o.gradeBands, us: false };
}

const chip = (on: boolean) =>
  `inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-[13px] transition ${on ? 'border-brand bg-brand/10 font-medium text-brand' : 'border-cream-line bg-white text-ink-soft hover:border-brand/50'}`;

export function SchoolSetupView() {
  const toast = useToast();
  const router = useRouter();
  const [opt, setOpt] = useState<Options | null>(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [country, setCountry] = useState('');
  const [board, setBoard] = useState('');
  const [terms, setTerms] = useState<string[]>([]);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [each, setEach] = useState(1);
  const [perClass, setPerClass] = useState<Record<string, number>>({});
  const [subjects, setSubjects] = useState<string[]>(DEFAULT_SUBJECTS.in);
  const [own, setOwn] = useState('');
  const [sports, setSports] = useState<string[]>([]);
  const [bands, setBands] = useState<Record<keyof Bands, string>>({ A: '90', B: '75', C: '60', D: '40' });

  useEffect(() => {
    appApi<{ school: School | null; options: Options }>(API)
      .then(({ school, options }) => {
        setOpt(options);
        if (!school) {
          // New school: start from the academy's own country when it's in the list.
          const guess = options.countries.find((c) => c.name === region().countryName)?.name ?? '';
          if (guess) {
            const L = listsFor(options, guess);
            setCountry(guess);
            setTerms(options.countries.find((c) => c.name === guess)?.terms ?? ['Term 1', 'Term 2', 'Term 3']);
            if (L.us) {
              setSubjects(DEFAULT_SUBJECTS.us);
              setBands({ A: '90', B: '80', C: '70', D: '60' });
            }
          }
          return;
        }
        setSaved(true);
        setCountry(school.country);
        setBoard(school.board);
        setTerms(school.terms);
        const inOrder = listsFor(options, school.country).classes.filter((c) => school.classes.includes(c));
        setFrom(inOrder[0] ?? '');
        setTo(inOrder[inOrder.length - 1] ?? '');
        const counts = Object.values(school.sections);
        const common = [...counts].sort((a, b) => counts.filter((x) => x === b).length - counts.filter((x) => x === a).length)[0] ?? 1;
        setEach(common);
        setPerClass(school.sections);
        setSubjects(school.subjects.filter((x) => x !== options.pe));
        setSports(school.sports);
        setBands({ A: String(school.gradeBands.A), B: String(school.gradeBands.B), C: String(school.gradeBands.C), D: String(school.gradeBands.D) });
      })
      .catch((e) => setError((e as Error).message));
  }, []);

  const L = opt ? listsFor(opt, country) : null;
  const classes = useMemo(() => {
    if (!L || !from || !to) return [];
    const a = L.classes.indexOf(from);
    const b = L.classes.indexOf(to);
    return a < 0 || b < 0 || b < a ? [] : L.classes.slice(a, b + 1);
  }, [L, from, to]);

  if (!opt || !L) return <div className={`card card-pad text-sm ${error ? 'text-danger' : 'text-ink-muted'}`}>{error || 'Loading…'}</div>;
  const o = opt;
  const sectionsOf = (c: string) => perClass[c] ?? each;
  const total = classes.reduce((n, c) => n + sectionsOf(c), 0);

  function pickCountry(name: string) {
    const was = listsFor(o, country);
    const next = listsFor(o, name);
    setCountry(name);
    setTerms(o.countries.find((c) => c.name === name)?.terms ?? ['Term 1', 'Term 2', 'Term 3']);
    if (was.us !== next.us) {
      if (!next.boards.includes(board)) setBoard('');
      if (!next.classes.includes(from)) setFrom('');
      if (!next.classes.includes(to)) setTo('');
      setPerClass({});
      setSubjects(next.us ? DEFAULT_SUBJECTS.us : DEFAULT_SUBJECTS.in);
      const g = next.gradeBands;
      setBands({ A: String(g.A), B: String(g.B), C: String(g.C), D: String(g.D) });
    }
  }
  function setTermCount(n: number) {
    setTerms((t) => (L!.termSets?.[String(n)] ? [...L!.termSets[String(n)]] : Array.from({ length: n }, (_, i) => t[i] ?? `Term ${i + 1}`)));
  }
  function check() {
    if (!country) return 'Choose your country.';
    if (!board) return L!.us ? 'Choose your curriculum.' : 'Choose your board.';
    if (terms.some((t) => !t.trim())) return 'Give every term a name.';
    if (!classes.length) return from && to ? '“To” must be the same class as “From” or a later one.' : 'Choose the first and last class.';
    if (!subjects.length) return 'Tick at least one subject.';
    if (!L!.us) {
      const v = (['A', 'B', 'C', 'D'] as const).map((g) => Number(bands[g]));
      if (!v.every((x) => x > 0 && x <= 100) || !(v[0] > v[1] && v[1] > v[2] && v[2] > v[3])) return 'Grades must go down: A above B, B above C, C above D (e.g. 90, 75, 60, 40).';
    }
    return '';
  }
  async function save() {
    const e = check();
    if (e) return toast(e, 'error');
    setBusy(true);
    try {
      const g = L!.us ? L!.gradeBands : { A: Number(bands.A), B: Number(bands.B), C: Number(bands.C), D: Number(bands.D) };
      const r = await appApi<{ made: { classes: number; sections: number; subjects: number } }>(API, {
        body: { country, board, terms: terms.map((t) => t.trim()), classes, sections: Object.fromEntries(classes.map((c) => [c, sectionsOf(c)])), subjects, sports, gradeBands: g },
      });
      toast(saved ? `Saved. Added ${r.made.classes} classes, ${r.made.sections} sections and ${r.made.subjects} subjects.` : 'Your school is ready.', 'success');
      // The website's own lists (classes, batches, subjects) come from its data: load them fresh.
      window.setTimeout(() => {
        router.push('/academy');
        window.location.reload();
      }, 600);
    } catch (err) {
      toast((err as Error).message, 'error');
      setBusy(false);
    }
  }

  const levelWord = L.us ? 'grade' : 'class';
  const subjectList = [...L.subjects, ...subjects.filter((x) => !L.subjects.includes(x))];
  return (
    <div className="space-y-5">
      <PageHeader back={{ href: '/academy', label: 'Academy setup' }} title={saved ? 'Edit school' : 'School setup'}/>

      <section className="card card-pad space-y-4">
        <CardHeader title="About your school" />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Country">
            <select className="select" value={country} onChange={(e) => pickCountry(e.target.value)}>
              <option value="">Choose your country</option>
              {o.countries.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
            </select>
          </Field>
          <Field label={L.boardLabel}>
            <select className="select" value={board} onChange={(e) => setBoard(e.target.value)}>
              <option value="">Choose your {L.boardLabel.toLowerCase()}</option>
              {L.boards.map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
          </Field>
        </div>
        <Field label="School year" hint={country ? 'Suggested for your country' : 'Choose your country first.'}>
          <select className="select sm:w-60" value={terms.length ? String(terms.length) : ''} onChange={(e) => setTermCount(Number(e.target.value))}>
            <option value="">Choose</option>
            {[2, 3, 4].map((n) => <option key={n} value={n}>{L.us ? (n === 2 ? '2 semesters' : n === 3 ? '3 trimesters' : '4 quarters') : `${n} terms`}</option>)}
          </select>
        </Field>
        {terms.length > 0 && (
          <div className="grid gap-2 sm:grid-cols-2">
            {terms.map((t, i) => (
              <input key={i} className="input" value={t} maxLength={30} onChange={(e) => setTerms((cur) => cur.map((x, k) => (k === i ? e.target.value : x)))} placeholder={`Term ${i + 1}`} />
            ))}
          </div>
        )}
      </section>

      <section className="card card-pad space-y-4">
        <CardHeader title={L.us ? 'Grades & sections' : 'Classes & sections'} />
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="From">
            <select className="select" value={from} onChange={(e) => setFrom(e.target.value)}>
              <option value="">First {levelWord}</option>
              {L.classes.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="To">
            <select className="select" value={to} onChange={(e) => setTo(e.target.value)}>
              <option value="">Last {levelWord}</option>
              {L.classes.filter((c) => !from || L.classes.indexOf(c) >= L.classes.indexOf(from)).map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
          <Field label={`Sections in each ${levelWord}`}>
            <select className="select" value={each} onChange={(e) => { setEach(Number(e.target.value)); setPerClass({}); }}>
              {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n === 1 ? '1 section (A)' : `${n} sections (A–${LETTERS[n - 1]})`}</option>)}
            </select>
          </Field>
        </div>
        {classes.length > 0 && (
          <>
            <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {classes.map((c) => (
                <label key={c} className="flex items-center justify-between gap-2 rounded-xl border border-cream-line px-3 py-2 text-sm">
                  <span className="font-medium">{c}</span>
                  <select className="select w-auto py-1 text-[13px]" value={sectionsOf(c)} onChange={(e) => setPerClass((p) => ({ ...p, [c]: Number(e.target.value) }))} aria-label={`Sections in ${c}`}>
                    {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n === 1 ? 'A' : `A–${LETTERS[n - 1]}`}</option>)}
                  </select>
                </label>
              ))}
            </div>
            <p className="text-[13px] text-ink-muted">{classes.length} {classes.length === 1 ? levelWord : `${levelWord === 'class' ? 'classes' : 'grades'}`} · {total} sections will be made, e.g. “{classes[0]} · A”.</p>
          </>
        )}
      </section>

      <section className="card card-pad space-y-4">
        <CardHeader title="Subjects & sports" />
        <div>
          <span className="label">Subjects</span>
          <div className="flex flex-wrap gap-1.5">
            <span className={chip(true)}><Check className="h-3 w-3" /> {o.pe}</span>
            {subjectList.map((x) => {
              const on = subjects.includes(x);
              return (
                <button key={x} type="button" className={chip(on)} aria-pressed={on} onClick={() => setSubjects((l) => (on ? l.filter((y) => y !== x) : [...l, x]))}>
                  {on && <Check className="h-3 w-3" />} {x}
                </button>
              );
            })}
          </div>
          <div className="mt-2 flex gap-2">
            <input className="input h-9 py-1 text-[13px]" value={own} maxLength={40} placeholder="Add another, e.g. French" onChange={(e) => setOwn(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); const v = own.trim(); if (v && !subjects.includes(v)) setSubjects((l) => [...l, v]); setOwn(''); } }} />
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { const v = own.trim(); if (v && !subjects.includes(v)) setSubjects((l) => [...l, v]); setOwn(''); }}><Plus className="h-4 w-4" /> Add</button>
          </div>
          <p className="mt-1 text-[12px] text-ink-muted">Physical Education is for every student: the PE teacher gives a grade {L.us ? 'A–F' : 'A–E'} each term.</p>
        </div>
        <div>
          <span className="label">Sports teams (optional)</span>
          <div className="flex flex-wrap gap-1.5">
            {o.sports.map((k) => {
              const on = sports.includes(k);
              return (
                <button key={k} type="button" className={chip(on)} aria-pressed={on} onClick={() => setSports((l) => (on ? l.filter((y) => y !== k) : [...l, k]))}>
                  {on && <Check className="h-3 w-3" />} {LABEL[k as ActivityKey] ?? k}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <section className="card card-pad">
        <CardHeader title={L.us ? 'Grading' : 'Grades from marks'} />
        {L.us ? (
          <p className="mt-2 text-sm text-ink-soft">Scores turn into US letter grades automatically, and report cards show the GPA. {US_SCALE_NOTE}</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-3">
              {(['A', 'B', 'C', 'D'] as const).map((g) => (
                <label key={g} className="w-24 text-center">
                  <span className="font-display text-xl font-extrabold">{g}</span>
                  <input className="input mt-1 text-center" inputMode="numeric" value={bands[g]} onChange={(e) => setBands((b) => ({ ...b, [g]: e.target.value.replace(/\D/g, '').slice(0, 3) }))} aria-label={`Grade ${g} from percent`} />
                  <span className="text-[12px] text-ink-muted">% and up</span>
                </label>
              ))}
              <div className="w-24 text-center">
                <span className="font-display text-xl font-extrabold">E</span>
                <div className="input mt-1 bg-cream-soft text-center text-ink-muted">&lt;{bands.D || '…'}</div>
                <span className="text-[12px] text-ink-muted">below</span>
              </div>
            </div>
          </>
        )}
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn btn-primary" disabled={busy} onClick={save}><Check className="h-4 w-4" /> {busy ? 'Saving…' : saved ? 'Save changes' : 'Create my school'}</button>
        <span className="text-[13px] text-ink-muted">{saved ? 'Existing classes and students are kept.' : ''}</span>
      </div>
    </div>
  );
}
