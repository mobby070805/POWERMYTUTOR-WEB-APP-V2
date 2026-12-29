'use client';

import { BookOpen, Star, Users } from 'lucide-react';
import { useState } from 'react';
import { EmptyState, PageHeader } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';
import { appApi, useOwnerData } from '@/lib/appApi';
import { words } from '@/lib/region';

interface Batch { id: string; centerId: string; classId: string; name: string; teacherId: string }
interface Cls { id: string; name: string; order: number }
interface Sub { id: string; centerId: string; name: string }
interface Teacher { id: string; name: string; centerId: string; status?: string; designation?: string }
interface Link { batchId: string; subjectId: string; teacherId: string }

/** The phone app's "who teaches what" for schools: each section's class teacher and subject teachers. */
export function SectionTeachersView() {
  const { data, error, reload } = useOwnerData();
  const [classId, setClassId] = useState('');
  if (!data) return <div className={`card card-pad text-sm ${error ? 'text-danger' : 'text-ink-muted'}`}>{error || 'Loading…'}</div>;
  const c = data.collections as unknown as { batches: Batch[]; classes: Cls[]; subjects: Sub[]; teachers: Teacher[] };
  if (!data.school) {
    return (
      <div>
        <PageHeader title="Section teachers" description="Who teaches what in each section." />
        <EmptyState icon={Users} title="For schools only" description="Set up your school first." />
      </div>
    );
  }
  const links = (data.subjectTeachers ?? []) as Link[];
  const classes = [...c.classes].filter((k) => c.batches.some((b) => b.classId === k.id)).sort((a, b) => a.order - b.order);
  const cid = classId || classes[0]?.id || '';
  const sections = c.batches.filter((b) => b.classId === cid).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  return (
    <div>
      <PageHeader title="Section teachers" />
      <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Class">
        {classes.map((k) => (
          <button key={k.id} role="tab" aria-selected={k.id === cid} onClick={() => setClassId(k.id)} className={`pill border px-3 py-1.5 text-[13px] ${k.id === cid ? 'border-brand bg-brand text-white' : 'border-ink/15 text-ink-soft hover:border-ink/30'}`}>{k.name}</button>
        ))}
      </div>
      {sections.length === 0 ? (
        <EmptyState icon={Users} title="No sections yet" description="No classes yet" />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {sections.map((b) => (
            <SectionCard
              key={`${b.id}:${b.teacherId}:${links.filter((l) => l.batchId === b.id).map((l) => l.subjectId + l.teacherId).join()}`}
              batch={b}
              label={`${c.classes.find((k) => k.id === b.classId)?.name ?? ''} · ${b.name}`}
              subjects={c.subjects.filter((x) => x.centerId === b.centerId).sort((x, y) => x.name.localeCompare(y.name))}
              teachers={c.teachers.filter((t) => t.status !== 'inactive' && t.centerId === b.centerId).sort((x, y) => x.name.localeCompare(y.name))}
              links={links.filter((l) => l.batchId === b.id)}
              onSaved={reload}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function SectionCard({ batch, label, subjects, teachers, links, onSaved }: { batch: Batch; label: string; subjects: Sub[]; teachers: Teacher[]; links: Link[]; onSaved: () => Promise<unknown> }) {
  const toast = useToast();
  const [classTeacher, setClassTeacher] = useState(batch.teacherId ?? '');
  const [bySubject, setBySubject] = useState<Record<string, string>>(() => Object.fromEntries(subjects.map((x) => [x.id, links.find((l) => l.subjectId === x.id)?.teacherId ?? ''])));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const changed = classTeacher !== (batch.teacherId ?? '') || subjects.some((x) => (bySubject[x.id] ?? '') !== (links.find((l) => l.subjectId === x.id)?.teacherId ?? ''));
  const missing = subjects.filter((x) => !bySubject[x.id]).length;
  const pick = (value: string, onChange: (v: string) => void, aria: string) => (
    <select className="select py-1.5 text-[13px]" value={value} onChange={(e) => onChange(e.target.value)} aria-label={aria}>
      <option value="">Not assigned</option>
      {teachers.map((t) => <option key={t.id} value={t.id}>{t.name}{t.designation ? ` · ${t.designation}` : ''}</option>)}
    </select>
  );
  async function save() {
    setError('');
    setBusy(true);
    try {
      await appApi('/api/app/owner/section-teachers', { body: { batchId: batch.id, classTeacherId: classTeacher, subjects: bySubject } });
      await onSaved();
      toast(`${label} saved`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="card card-pad">
      <h3 className="font-display text-lg font-bold">{label}</h3>
      {teachers.length === 0 ? (
        <p className="mt-2 text-sm text-ink-muted">No teachers yet</p>
      ) : (
        <>
          <div className="mt-3 flex items-center gap-3">
            <Star className="h-4 w-4 shrink-0 text-brand" strokeWidth={1.8} />
            <span className="w-40 shrink-0 text-[13px] font-semibold">{words().classTeacher}</span>
            <span className="min-w-0 flex-1">{pick(classTeacher, setClassTeacher, words().classTeacher)}</span>
          </div>
          <div className="mt-4 flex items-center gap-2 text-[13px] font-semibold"><BookOpen className="h-4 w-4 text-brand" strokeWidth={1.8} />Subject teachers</div>
          {subjects.length === 0 ? (
            <p className="mt-1 text-[13px] text-ink-muted">No subjects yet</p>
          ) : (
            <div className="mt-2 divide-y divide-ink/[0.06]">
              {subjects.map((x) => (
                <div key={x.id} className="flex items-center gap-3 py-1.5">
                  <span className="w-40 shrink-0 truncate pl-6 text-[13px]">{x.name}</span>
                  <span className="min-w-0 flex-1">{pick(bySubject[x.id] ?? '', (v) => setBySubject((m) => ({ ...m, [x.id]: v })), `${x.name} teacher`)}</span>
                </div>
              ))}
            </div>
          )}
          {missing > 0 && <p className="mt-2 text-[12px] text-brand">{missing} {missing === 1 ? 'subject has' : 'subjects have'} no teacher yet.</p>}
          {error && <p className="mt-2 text-sm text-danger">{error}</p>}
          <button className="btn-primary btn-sm mt-3" onClick={save} disabled={busy || !changed}>Save</button>
        </>
      )}
    </section>
  );
}
