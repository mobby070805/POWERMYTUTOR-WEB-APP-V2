'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, CheckCircle2, Circle, Clock, EyeOff, Send } from 'lucide-react';
import { useMemo, useState } from 'react';
import { EmptyState, Field } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';
import { formatDate } from '@/lib/format';
import { portalApi } from '@/lib/portalApi';
import { isUS, usLetter, words, localDay } from '@/lib/region';
import { addDays } from './familyData';
import { Section } from './PortalShell';
import { useAct, useTV } from './TeacherPages';
import { PE, useTeacher, type TSchool } from './teacherData';

/**
 * The school-only teacher pages on the web, the same as the phone app:
 * term results (class teacher), PE grades (PE teacher) and New exam (school or tuition).
 */

const QUICK = ['Excellent work this term.', 'Good progress. Keep it up.', 'Can do better with regular practice.', 'Needs more attention in class.'];
const gradeFor = (pct: number, b: TSchool['gradeBands']) => (isUS() ? usLetter(pct) : pct >= b.A ? 'A' : pct >= b.B ? 'B' : pct >= b.C ? 'C' : pct >= b.D ? 'D' : 'E');
const gradeChoices = () => (isUS() ? ['A', 'B', 'C', 'D', 'F'] : ['A', 'B', 'C', 'D', 'E']);

const Back = ({ href = '/teach/more', label = 'More' }: { href?: string; label?: string }) => (
  <Link href={href} className="mb-3 inline-block text-sm text-ink-muted hover:text-ink">← {label}</Link>
);

function Pickers({ sections, batchId, setBatchId, terms, term, setTerm }: { sections: { id: string; label: string }[]; batchId: string; setBatchId: (v: string) => void; terms: string[]; term: string; setTerm: (v: string) => void }) {
  return (
    <div className="mb-4 grid gap-3 sm:grid-cols-2">
      <Field label="Section">
        <select className="select" value={batchId} onChange={(e) => setBatchId(e.target.value)}>
          {sections.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
        </select>
      </Field>
      <Field label="Term">
        <select className="select" value={term} onChange={(e) => setTerm(e.target.value)}>
          {terms.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </Field>
    </div>
  );
}

/* ---------- Term results (class teacher) ---------- */

export function TermResults() {
  const v = useTV();
  const toast = useToast();
  const { reload } = useTeacher();
  const sections = v.school ? v.classBatches : [];
  const [batchId, setBatchId] = useState(sections[0]?.id ?? '');
  const [term, setTerm] = useState(v.school?.terms[0] ?? '');
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState<'' | 'save' | 'publish'>('');
  if (!v.school || !sections.length) {
    return <div className="max-w-2xl"><Back /><div className="card"><EmptyState icon={Send} title="Only for class teachers"/></div></div>;
  }
  const school = v.school;
  const batch = v.byId.batch.get(batchId);
  const roster = batchId ? v.roster(batchId) : [];
  const published = school.published.find((p) => p.batchId === batchId && p.term === term);
  const termExams = batch ? v.exams.filter((e) => v.examTag(e.id)?.kind === 'term' && v.examTag(e.id)?.term === term && v.examBatches(e).some((b) => b.id === batchId)) : [];
  const pos = (n: string) => school.order.indexOf(n) + 1 || 999;
  const subjects = batch ? school.subjects.filter((x) => x.centerId === batch.centerId && x.name !== PE).sort((a, b) => pos(a.name) - pos(b.name)) : [];
  const status = subjects.map((sub) => {
    const ex = termExams.filter((e) => e.subjectId === sub.id);
    const entered = roster.filter((st) => ex.length && ex.every((e) => { const m = v.markOf(e.id, st.id); return m && (m.absent || m.marks != null); })).length;
    return { sub, exams: ex.length, entered };
  });
  const peDone = roster.filter((st) => school.peGrades.some((g) => g.studentId === st.id && g.term === term)).length;
  const pending = status.filter((x) => !x.exams || x.entered < roster.length).length + (peDone < roster.length ? 1 : 0);
  const resultOf = (sid: string) => {
    let got = 0;
    let max = 0;
    for (const e of termExams) {
      const m = v.markOf(e.id, sid);
      if (m && !m.absent && m.marks != null) {
        got += m.marks;
        max += e.maxMarks;
      }
    }
    if (!max) return null;
    const pct = Math.round((got / max) * 1000) / 10;
    return { pct, grade: gradeFor(pct, school.gradeBands) };
  };
  const savedRemark = (sid: string) => school.remarks.find((r) => r.studentId === sid && r.term === term)?.remark ?? '';
  const remarkOf = (sid: string) => edits[`${term}:${sid}`] ?? savedRemark(sid);
  const setRemark = (sid: string, t: string) => setEdits((e) => ({ ...e, [`${term}:${sid}`]: t }));
  const changed = roster.filter((st) => edits[`${term}:${st.id}`] !== undefined && edits[`${term}:${st.id}`] !== savedRemark(st.id));
  const withRemark = roster.filter((st) => remarkOf(st.id).trim()).length;

  async function saveRemarks(quiet = false) {
    if (!changed.length) return true;
    setBusy('save');
    try {
      await portalApi('/api/app/teacher/term', { body: { action: 'remarks', batchId, term, remarks: Object.fromEntries(changed.map((st) => [st.id, remarkOf(st.id)])) } });
      await reload();
      setEdits({});
      if (!quiet) toast('Remarks saved', 'success');
      return true;
    } catch (e) {
      toast((e as Error).message, 'error');
      return false;
    } finally {
      setBusy('');
    }
  }
  async function publish() {
    const action = published ? 'unpublish' : 'publish';
    const ask = published
      ? 'Unpublish this result?'
      : pending
        ? `${pending} ${pending === 1 ? 'item is' : 'items are'} not complete yet (see the checklist). Publish the ${term} result anyway?`
        : `Publish the ${term} result for ${roster.length} students?`;
    if (!window.confirm(ask)) return;
    if (action === 'publish' && !(await saveRemarks(true))) return;
    setBusy('publish');
    try {
      await portalApi('/api/app/teacher/term', { body: { action, batchId, term } });
      await reload();
      toast(action === 'publish' ? `${term} result published. Parents have been told.` : 'Result hidden from parents again.', 'success');
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy('');
    }
  }

  return (
    <div className="max-w-2xl">
      <Back />
      <h1 className="mb-1 font-display text-2xl font-extrabold">Term results</h1>
      <Pickers sections={sections.map((b) => ({ id: b.id, label: v.batchLabel(b) }))} batchId={batchId} setBatchId={setBatchId} terms={school.terms} term={term} setTerm={setTerm} />
      <div className={`mb-4 flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm ${published ? 'border-green-200 bg-green-50 text-green-700' : 'border-cream-line bg-cream-soft text-ink-soft'}`}>
        {published ? <CheckCircle2 className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
        {published ? `Published ${formatDate(localDay(published.at), { year: true })}` : 'Not published'}
      </div>

      <Section title="Checklist">
        <div className="card divide-y divide-cream-line overflow-hidden">
          {status.map((x) => {
            const ok = x.exams > 0 && x.entered >= roster.length;
            return (
              <div key={x.sub.id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
                {ok ? <CheckCircle2 className="h-4 w-4 text-green-600" /> : x.exams ? <Clock className="h-4 w-4 text-brand" /> : <Circle className="h-4 w-4 text-ink-faint" />}
                <span className="flex-1 font-medium">{x.sub.name}</span>
                <span className={ok ? 'text-green-700' : 'text-ink-muted'}>{!x.exams ? 'No term exam yet' : ok ? 'Done' : `${x.entered}/${roster.length} entered`}</span>
              </div>
            );
          })}
          <div className="flex items-center gap-3 px-5 py-2.5 text-sm">
            {peDone >= roster.length && roster.length ? <CheckCircle2 className="h-4 w-4 text-green-600" /> : <Clock className="h-4 w-4 text-brand" />}
            <span className="flex-1 font-medium">PE grade</span>
            <span className={peDone >= roster.length && roster.length ? 'text-green-700' : 'text-ink-muted'}>{peDone >= roster.length && roster.length ? 'Done' : `${peDone}/${roster.length} graded`}</span>
          </div>
        </div>
      </Section>

      <Section title="Your remarks" right={`${withRemark}/${roster.length}`}>
        {roster.length === 0 ? (
          <div className="card"><EmptyState icon={Send} title="No students in this section" description="No students in this section yet" /></div>
        ) : (
          <div className="card divide-y divide-cream-line overflow-hidden">
            {roster.map((st) => {
              const r = resultOf(st.id);
              const isOpen = open === st.id;
              const text = remarkOf(st.id);
              return (
                <div key={st.id} className="px-5 py-3">
                  <button type="button" className="flex w-full items-center gap-3 text-left" onClick={() => setOpen(isOpen ? null : st.id)}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{st.name}</span>
                      <span className="block truncate text-[13px] text-ink-muted">{text.trim() ? text : 'Click to write a remark'}</span>
                    </span>
                    {r ? <span className="text-sm font-semibold">{r.pct}% · <span className="text-brand">{r.grade}</span></span> : <span className="text-[13px] text-ink-muted">No marks</span>}
                  </button>
                  {isOpen && (
                    <div className="mt-2">
                      <textarea className="input min-h-[72px]" maxLength={300} value={text} onChange={(e) => setRemark(st.id, e.target.value)} placeholder="Write a short remark" />
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {QUICK.map((q) => (
                          <button key={q} type="button" className="rounded-full border border-cream-line bg-white px-3 py-1 text-[12px] text-ink-soft hover:border-brand/50" onClick={() => setRemark(st.id, q)}>{q}</button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Section>

      {roster.length > 0 && (
        <div className="mt-4 flex gap-2">
          <button type="button" className="btn btn-ghost flex-1" disabled={!changed.length || !!busy} onClick={() => saveRemarks()}>{busy === 'save' ? 'Saving…' : changed.length ? `Save remarks (${changed.length})` : 'Saved'}</button>
          <button type="button" className={`btn flex-1 ${published ? 'btn-ghost' : 'btn-primary'}`} disabled={!!busy} onClick={publish}>
            {published ? <EyeOff className="h-4 w-4" /> : <Send className="h-4 w-4" />} {busy === 'publish' ? 'Working…' : published ? 'Unpublish' : 'Publish'}
          </button>
        </div>
      )}
    </div>
  );
}

/* ---------- PE grades (PE teacher) ---------- */

type Entry = { grade: string; remark: string };

export function PeGrades() {
  const v = useTV();
  const { act, busy } = useAct();
  const sections = v.school ? v.batches.filter((b) => v.school!.peBatchIds.includes(b.id)) : [];
  const [batchId, setBatchId] = useState(sections[0]?.id ?? '');
  const [term, setTerm] = useState(v.school?.terms[0] ?? '');
  const [edits, setEdits] = useState<Record<string, Entry>>({});
  if (!v.school || !sections.length) {
    return <div className="max-w-2xl"><Back /><div className="card"><EmptyState icon={Check} title="No PE sections" description="You are not a PE teacher for any section." /></div></div>;
  }
  const school = v.school;
  const roster = batchId ? v.roster(batchId) : [];
  const savedOf = (sid: string): Entry => {
    const g = school.peGrades.find((x) => x.studentId === sid && x.term === term);
    return { grade: g?.grade ?? '', remark: g?.remark ?? '' };
  };
  const valueOf = (sid: string) => edits[`${term}:${sid}`] ?? savedOf(sid);
  const set = (sid: string, patch: Partial<Entry>) => setEdits((e) => ({ ...e, [`${term}:${sid}`]: { ...valueOf(sid), ...patch } }));
  const done = roster.filter((st) => valueOf(st.id).grade).length;
  async function save() {
    const r = await act('/api/app/teacher/term', { action: 'pe', batchId, term, grades: Object.fromEntries(roster.map((st) => [st.id, valueOf(st.id)])) }, 'PE grades saved');
    if (r) setEdits({});
  }
  return (
    <div className="max-w-2xl">
      <Back />
      <h1 className="mb-1 font-display text-2xl font-extrabold">PE grades</h1>
      <Pickers sections={sections.map((b) => ({ id: b.id, label: v.batchLabel(b) }))} batchId={batchId} setBatchId={setBatchId} terms={school.terms} term={term} setTerm={setTerm} />
      {v.isPublished(batchId, term) && <p className="mb-3 text-[13px] text-ink-muted">Already published. Changes are visible to parents.</p>}
      {roster.length === 0 ? (
        <div className="card"><EmptyState icon={Check} title="No students in this section" description="No students in this section yet" /></div>
      ) : (
        <>
          <div className="card divide-y divide-cream-line overflow-hidden">
            {roster.map((st) => {
              const x = valueOf(st.id);
              return (
                <div key={st.id} className="flex flex-wrap items-center gap-3 px-5 py-2.5">
                  <span className="min-w-[140px] flex-1 text-sm font-medium">{st.name}</span>
                  <div className="flex gap-1" role="radiogroup" aria-label={`${st.name} grade`}>
                    {gradeChoices().map((g) => {
                      const on = x.grade === g;
                      return (
                        <button key={g} type="button" role="radio" aria-checked={on} onClick={() => set(st.id, { grade: on ? '' : g })} className={`h-8 w-8 rounded-lg border text-sm font-bold ${on ? 'border-brand bg-brand text-white' : 'border-cream-line bg-white text-ink-soft hover:border-brand/50'}`}>{g}</button>
                      );
                    })}
                  </div>
                  <input className="input h-9 w-full py-1 text-[13px] sm:w-56" maxLength={140} value={x.remark} onChange={(e) => set(st.id, { remark: e.target.value })} placeholder="Remark (optional), e.g. Good stamina" />
                </div>
              );
            })}
          </div>
          <div className="mt-3 flex items-center justify-between gap-3">
            <span className="text-sm text-ink-muted">{done} of {roster.length} graded</span>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={save}><Check className="h-4 w-4" /> Save grades</button>
          </div>
        </>
      )}
    </div>
  );
}

/* ---------- New exam ---------- */

export function NewExam() {
  const v = useTV();
  return v.school ? <SchoolExam /> : <TuitionExam />;
}

function ExamBits({ name, setName, date, setDate, max, setMax, today }: { name: string; setName: (v: string) => void; date: string; setDate: (v: string) => void; max: string; setMax: (v: string) => void; today: string }) {
  return (
    <>
      <Field label="Exam name"><input className="input" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Maths test 1" /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Date"><input type="date" className="input" min={addDays(today, -30)} max={addDays(today, 30)} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="Max marks"><input className="input" inputMode="numeric" value={max} onChange={(e) => setMax(e.target.value.replace(/\D/g, '').slice(0, 4))} /></Field>
      </div>
    </>
  );
}

function useCreate() {
  const toast = useToast();
  const router = useRouter();
  const { reload } = useTeacher();
  const [busy, setBusy] = useState(false);
  async function run(bodies: Record<string, unknown>[]) {
    setBusy(true);
    try {
      for (const body of bodies) await portalApi('/api/app/teacher/exams', { body });
      await reload();
      toast('Exam created. Enter marks when ready.', 'success');
      router.push('/teach/marks');
    } catch (e) {
      toast((e as Error).message, 'error');
      setBusy(false);
    }
  }
  return { run, busy, toast };
}

function SchoolExam() {
  const v = useTV();
  const school = v.school!;
  const { run, busy, toast } = useCreate();
  const [subjectId, setSubjectId] = useState('');
  const [batchIds, setBatchIds] = useState<string[]>([]);
  const [term, setTerm] = useState(school.terms[0] ?? '');
  const [kind, setKind] = useState<'term' | 'test' | ''>('');
  const [name, setName] = useState('');
  const [touched, setTouched] = useState(false);
  const [date, setDate] = useState(v.today);
  const [max, setMax] = useState('100');
  // The subjects this teacher teaches (not PE: PE gets a grade). A class teacher with no subject roles may use any.
  const subjects = useMemo(() => {
    const mine = new Set(v.batches.flatMap((b) => v.subjectsIn(b.id)));
    const list = mine.size ? school.subjects.filter((x) => mine.has(x.id)) : school.subjects;
    const seen = new Set<string>();
    return list.filter((x) => x.name !== PE && !seen.has(x.name) && seen.add(x.name)).sort((a, b) => a.name.localeCompare(b.name));
  }, [v, school]);
  if (!subjects.length) return <div className="max-w-xl"><Back href="/teach/marks" label="Marks" /><div className="card"><EmptyState icon={Check} title="No subjects yet" description="No subject assigned yet." /></div></div>;
  const subjectName = subjects.find((x) => x.id === subjectId)?.name ?? '';
  const sameName = new Set(school.subjects.filter((x) => x.name === subjectName).map((x) => x.id));
  const sections = v.batches
    .filter((b) => v.subjectsIn(b.id).some((id) => sameName.has(id)) || (v.isClassTeacher(b.id) && !v.subjectsIn(b.id).length))
    .sort((a, b) => v.batchLabel(a).localeCompare(v.batchLabel(b), undefined, { numeric: true }));
  const autoName = subjectName ? (kind === 'term' ? `${term} ${subjectName}` : `${subjectName} class test`) : '';
  const shown = touched ? name : autoName;
  function create() {
    if (!subjectId) return toast('Choose the subject.', 'error');
    if (!batchIds.length) return toast('Choose at least one section.', 'error');
    if (!kind) return toast('Choose the exam type.', 'error');
    if (!shown.trim()) return toast('Give the exam a name.', 'error');
    const m = Number(max);
    if (!Number.isInteger(m) || m < 1 || m > 1000) return toast('Max marks must be between 1 and 1000.', 'error');
    // The exam belongs to one subject per branch: send the matching subject for each branch's sections.
    const byBranch = new Map<string, string[]>();
    for (const id of batchIds) {
      const b = v.byId.batch.get(id);
      if (b) byBranch.set(b.centerId, [...(byBranch.get(b.centerId) ?? []), id]);
    }
    run([...byBranch].map(([centerId, ids]) => ({ subjectId: school.subjects.find((x) => x.name === subjectName && x.centerId === centerId)?.id ?? subjectId, batchIds: ids, term, kind, name: shown.trim(), date, maxMarks: m })));
  }
  return (
    <div className="max-w-xl">
      <Back href="/teach/marks" label="Marks" />
      <h1 className="mb-4 font-display text-2xl font-extrabold">New exam</h1>
      <div className="card card-pad space-y-4">
        <Field label="Subject">
          <select className="select" value={subjectId} onChange={(e) => { setSubjectId(e.target.value); setBatchIds([]); }}>
            <option value="">Choose the subject</option>
            {subjects.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </Field>
        <div>
          <span className="label">Sections</span>
          {!subjectId ? <p className="text-[13px] text-ink-muted">Choose the subject first.</p> : !sections.length ? <p className="text-[13px] text-ink-muted">No sections for this subject.</p> : (
            <div className="flex flex-wrap gap-1.5">
              {sections.map((b) => {
                const on = batchIds.includes(b.id);
                return <button key={b.id} type="button" aria-pressed={on} onClick={() => setBatchIds((l) => (on ? l.filter((x) => x !== b.id) : [...l, b.id]))} className={`rounded-full border px-3 py-1.5 text-[13px] ${on ? 'border-brand bg-brand/10 font-medium text-brand' : 'border-cream-line bg-white text-ink-soft hover:border-brand/50'}`}>{v.batchLabel(b)}</button>;
              })}
            </div>
          )}
        </div>
        <div>
          <span className="label">Type</span>
          <div className="grid grid-cols-2 gap-2">
            {(['test', 'term'] as const).map((k) => (
              <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={`rounded-xl border px-3 py-2.5 text-left ${kind === k ? 'border-brand bg-brand text-white' : 'border-cream-line bg-white hover:border-brand/50'}`}>
                <span className="block text-sm font-semibold">{k === 'term' ? 'Term exam' : 'Class test'}</span>
                <span className={`block text-[12px] ${kind === k ? 'text-white/80' : 'text-ink-muted'}`}>{k === 'term' ? 'Counts in the term result & report card' : 'Practice · parents see it at once'}</span>
              </button>
            ))}
          </div>
        </div>
        <Field label="Term">
          <select className="select" value={term} onChange={(e) => setTerm(e.target.value)}>
            {school.terms.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </Field>
        <ExamBits name={shown} setName={(x) => { setTouched(true); setName(x); }} date={date} setDate={setDate} max={max} setMax={setMax} today={v.today} />
        {kind === 'term' && <p className="flex items-center gap-2 text-[13px] text-ink-muted"><EyeOff className="h-4 w-4" /> Parents see term exam marks only when the class teacher publishes the {term} result.</p>}
        <button type="button" className="btn btn-primary w-full" disabled={busy} onClick={create}><Check className="h-4 w-4" /> {busy ? 'Creating…' : 'Create exam'}</button>
      </div>
      <p className="mt-3 text-center text-[13px] text-ink-muted">Then enter marks in {words().marks}. Grades are worked out automatically.</p>
    </div>
  );
}

function TuitionExam() {
  const v = useTV();
  const { run, busy, toast } = useCreate();
  const batches = v.marksBatches.filter((b) => v.isClassTeacher(b.id));
  const [subject, setSubject] = useState('');
  const [typed, setTyped] = useState('');
  const [batchIds, setBatchIds] = useState<string[]>(() => (batches.length === 1 ? [batches[0].id] : []));
  const [name, setName] = useState('');
  const [touched, setTouched] = useState(false);
  const [date, setDate] = useState(v.today);
  const [max, setMax] = useState('100');
  if (!batches.length) return <div className="max-w-xl"><Back href="/teach/marks" label="Marks" /><div className="card"><EmptyState icon={Check} title="No batches for exams" description="No batches use marks." /></div></div>;
  const seen = new Set<string>();
  const subjects = (v.allSubjects ?? []).filter((x) => !seen.has(x.name.toLowerCase()) && seen.add(x.name.toLowerCase())).sort((a, b) => a.name.localeCompare(b.name));
  const NEW = '__new';
  const subjectName = subject === NEW ? typed.trim() : subjects.find((x) => x.id === subject)?.name ?? '';
  const shown = touched ? name : subjectName ? `${subjectName} test` : '';
  function create() {
    if (!subjectName) return toast('Choose or type the subject.', 'error');
    if (!batchIds.length) return toast('Choose at least one batch.', 'error');
    if (!shown.trim()) return toast('Give the exam a name.', 'error');
    const m = Number(max);
    if (!Number.isInteger(m) || m < 1 || m > 1000) return toast('Max marks must be between 1 and 1000.', 'error');
    run([{ subjectId: subject !== NEW ? subject : '', subjectName: subject === NEW ? subjectName : '', batchIds, name: shown.trim(), date, maxMarks: m }]);
  }
  return (
    <div className="max-w-xl">
      <Back href="/teach/marks" label="Marks" />
      <h1 className="mb-4 font-display text-2xl font-extrabold">New exam</h1>
      <div className="card card-pad space-y-4">
        <Field label="Subject">
          <select className="select" value={subject} onChange={(e) => setSubject(e.target.value)}>
            <option value="">Choose the subject</option>
            {subjects.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            <option value={NEW}>+ New subject</option>
          </select>
        </Field>
        {subject === NEW && <Field label="New subject name"><input className="input" autoFocus maxLength={60} value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="e.g. Mathematics" /></Field>}
        <div>
          <span className="label">Batches</span>
          <div className="flex flex-wrap gap-1.5">
            {batches.map((b) => {
              const on = batchIds.includes(b.id);
              return <button key={b.id} type="button" aria-pressed={on} onClick={() => setBatchIds((l) => (on ? l.filter((x) => x !== b.id) : [...l, b.id]))} className={`rounded-full border px-3 py-1.5 text-[13px] ${on ? 'border-brand bg-brand/10 font-medium text-brand' : 'border-cream-line bg-white text-ink-soft hover:border-brand/50'}`}>{v.batchLabel(b)}</button>;
            })}
          </div>
        </div>
        <ExamBits name={shown} setName={(x) => { setTouched(true); setName(x); }} date={date} setDate={setDate} max={max} setMax={setMax} today={v.today} />
        <button type="button" className="btn btn-primary w-full" disabled={busy} onClick={create}><Check className="h-4 w-4" /> {busy ? 'Creating…' : 'Create exam'}</button>
      </div>
      <p className="mt-3 text-center text-[13px] text-ink-muted">Then enter marks in {words().marks}. Parents see the marks, grade, highest and class average.</p>
    </div>
  );
}
