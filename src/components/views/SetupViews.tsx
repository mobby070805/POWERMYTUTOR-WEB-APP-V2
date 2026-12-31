'use client';

import { BookOpen, CalendarRange, Check, Copy, Mail, Pencil, Phone, Plus, Smartphone, UserRound } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ConfirmDialog, Modal } from '@/components/ui/Modal';
import { InfoTip } from '@/components/ui/InfoTip';
import { EmptyState, Field, PageHeader } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';
import { averageOf, examStats, hasResults } from '@/lib/analytics';
import { academicYearFor, formatDate, plural, todayISO, whatsappNumber } from '@/lib/format';
import { useStore } from '@/lib/store';
import { grantAccess, inviteText, isValidLogin, sameLogin } from '@/lib/teacherApp';
import type { Subject, Teacher } from '@/lib/types';
import { WhatsAppLogo } from '@/components/ui/WhatsAppLogo';
import { localDay } from '@/lib/region';
import { useTerms } from '@/lib/terms';
import { useOwnerData } from '@/lib/appApi';
import Link from 'next/link';

/* ---------------------------------- Subjects --------------------------------- */

export function SubjectsView() {
  const { subjects, allExams, teachers, deleteSubject } = useStore();
  const toast = useToast();
  const [form, setForm] = useState<{ open: boolean; subject: Subject | null }>({ open: false, subject: null });
  const [remove, setRemove] = useState<Subject | null>(null);

  return (
    <div>
      <PageHeader
        title="Subjects"
        description="Used when scheduling exams and assigning teachers."
        actions={
          <button className="btn-primary btn-sm" onClick={() => setForm({ open: true, subject: null })}>
            <Plus className="h-4 w-4" strokeWidth={2} />
            Add subject
          </button>
        }
      />
      {subjects.length === 0 ? (
        <div className="card">
          <EmptyState icon={BookOpen} title="No subjects yet" description="Add the subjects you teach, e.g. Mathematics." />
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {subjects.map((s) => {
            const n = allExams.filter((e) => e.subjectId === s.id).length;
            const t = teachers.filter((x) => x.subjectIds.includes(s.id)).length;
            return (
              <button key={s.id} onClick={() => setForm({ open: true, subject: s })} className="card-link card-pad group flex h-full flex-col text-left">
                <div className="flex items-start justify-between gap-2">
                  <BookOpen className="h-5 w-5 text-ink" strokeWidth={1.6} />
                  <Pencil className="h-3.5 w-3.5 text-ink-faint transition group-hover:text-ink" strokeWidth={1.8} />
                </div>
                <h3 className="mt-3 font-display text-[15px] font-bold tracking-tight">{s.name}</h3>
                <p className="num text-[12px] text-ink-muted">{s.code}</p>
                <p className="mt-1 line-clamp-2 hidden text-[13px] text-ink-muted sm:block">{s.description}</p>
                <p className="mt-auto pt-3 text-[12px] text-ink-muted">
                  {plural(n, 'exam')} · {plural(t, 'teacher')}
                </p>
              </button>
            );
          })}
        </div>
      )}
      <SubjectForm
        open={form.open}
        subject={form.subject}
        onClose={() => setForm({ open: false, subject: null })}
        onDelete={(s) => setRemove(s)}
      />
      <ConfirmDialog
        open={!!remove}
        onClose={() => setRemove(null)}
        title={`Delete ${remove?.name}?`}
        message="Subjects used by exams can’t be deleted."
        onConfirm={() => {
          if (!remove) return;
          const r = deleteSubject(remove.id);
          toast(r.ok ? 'Subject deleted' : r.message, r.ok ? 'info' : 'error');
        }}
      />
    </div>
  );
}

function SubjectForm({ open, subject, onClose, onDelete }: { open: boolean; subject: Subject | null; onClose: () => void; onDelete: (s: Subject) => void }) {
  const { saveSubject } = useStore();
  const toast = useToast();
  const [d, setD] = useState({ name: '', code: '', description: '' });
  const [error, setError] = useState('');
  useEffect(() => {
    if (open) {
      setD({ name: subject?.name ?? '', code: subject?.code ?? '', description: subject?.description ?? '' });
      setError('');
    }
  }, [open, subject]);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={subject ? 'Edit subject' : 'Add subject'}
      size="sm"
      footer={
        <>
          {subject && (
            <button className="mr-auto text-[13px] font-medium text-danger hover:underline" onClick={() => (onClose(), onDelete(subject))}>
              Delete
            </button>
          )}
          <button className="btn-ghost btn-sm" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary btn-sm" form="subject-form" type="submit">
            Save
          </button>
        </>
      }
    >
      <form
        id="subject-form"
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!d.name.trim()) return setError('Enter a subject name.');
          saveSubject({ id: subject?.id, ...d });
          toast(subject ? 'Subject updated' : `${d.name.trim()} added`);
          onClose();
        }}
      >
        <Field label="Name" error={error}>
          <input autoFocus className="input" value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} placeholder="e.g. Physics" />
        </Field>
        <Field label="Short code" hint="Shown on exports. Defaults to the first letters.">
          <input className="input uppercase" value={d.code} onChange={(e) => setD({ ...d, code: e.target.value })} placeholder="PHY" maxLength={8} />
        </Field>
        <Field label="Description">
          <input className="input" value={d.description} onChange={(e) => setD({ ...d, description: e.target.value })} />
        </Field>
      </form>
    </Modal>
  );
}

/* ---------------------------------- Teachers --------------------------------- */

export function TeachersView() {
  const { teachers, batches, subjects, classNames, subjectById } = useStore();
  const [form, setForm] = useState<{ open: boolean; teacher: Teacher | null }>({ open: false, teacher: null });
  const [accessFor, setAccessFor] = useState<string | null>(null);
  const t = useTerms();
  // App logins live on the server (App logins page); show who has one.
  const { data: owner } = useOwnerData();
  const logins = ((owner as { logins?: { role: string; links: { teacherId?: string }; active: boolean; lastLoginAt: string | null }[] } | null)?.logins ?? []).filter((l) => l.role === 'teacher');

  return (
    <div>
      <PageHeader
        title="Teachers"
        description={`${plural(teachers.length, 'teacher')} · assign them to batches from ${t.Levels} & batches`}
        actions={
          <button className="btn-primary btn-sm" onClick={() => setForm({ open: true, teacher: null })}>
            <Plus className="h-4 w-4" strokeWidth={2} />
            Add teacher
          </button>
        }
      />
      {teachers.length === 0 ? (
        <div className="card">
          <EmptyState icon={UserRound} title="No teachers yet" />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-3">
          {teachers.map((t) => {
            const tb = batches.filter((b) => b.teacherId === t.id);
            const login = logins.find((l) => l.links.teacherId === t.id && l.active);
            return (
              <div key={t.id} className="card card-pad flex flex-col">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate font-display text-[15px] font-bold tracking-tight">{t.name}</h3>
                    <p className="truncate text-[13px] text-ink-muted">{t.designation || 'Teacher'}</p>
                  </div>
                  <button className="icon-btn -mr-2 -mt-2" onClick={() => setForm({ open: true, teacher: t })} aria-label={`Edit ${t.name}`}>
                    <Pencil className="h-4 w-4" strokeWidth={1.8} />
                  </button>
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {t.subjectIds.map((id) => (
                    <span key={id} className="pill-outline">
                      {subjectById.get(id)?.name}
                    </span>
                  ))}
                  {t.subjectIds.length === 0 && subjects.length > 0 && <span className="text-[12px] text-ink-faint">No subjects</span>}
                </div>
                <div className="mt-3 space-y-1 text-[13px] text-ink-soft">
                  {t.phone && (
                    <a href={`tel:${t.phone.replace(/\s/g, '')}`} className="flex items-center gap-2 hover:text-ink">
                      <Phone className="h-3.5 w-3.5 text-ink-muted" strokeWidth={1.8} />
                      <span className="num">{t.phone}</span>
                    </a>
                  )}
                  {t.email && (
                    <a href={`mailto:${t.email}`} className="flex items-center gap-2 hover:text-ink">
                      <Mail className="h-3.5 w-3.5 text-ink-muted" strokeWidth={1.8} />
                      <span className="truncate">{t.email}</span>
                    </a>
                  )}
                </div>
                <div className="mt-auto border-t border-ink/[0.07] pt-3 text-[12px] text-ink-muted">
                  {tb.length ? (
                    <>
                      <span className="font-semibold text-ink">{plural(tb.length, 'batch', 'batches')}:</span>{' '}
                      {tb.map((b) => `${classNames.get(b.classId)} ${b.name}`).join(', ')}
                    </>
                  ) : (
                    'No batches assigned'
                  )}
                </div>
                <div className="mt-2 flex items-center justify-between gap-2 text-[12px]">
                  <span className="inline-flex items-center gap-1.5 text-ink-muted">
                    <Smartphone className="h-3.5 w-3.5" strokeWidth={1.8} />
                    {login ? (login.lastLoginAt ? <span className="font-semibold text-green">Using the teacher app</span> : 'Login made · not signed in yet') : owner ? 'No app login' : ''}
                  </span>
                  {owner && (
                    <Link href="/logins" className="font-semibold text-ink hover:underline">
                      {login ? 'App logins' : 'Make login'}
                    </Link>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
      <TeacherForm open={form.open} teacher={form.teacher} onClose={() => setForm({ open: false, teacher: null })} onInvite={setAccessFor} />
      <AccessModal teacherId={accessFor} onClose={() => setAccessFor(null)} />
    </div>
  );
}

/** Shows a teacher's app sign-in details and sends the invite. The code is single-use; the teacher sets their own password. */
function AccessModal({ teacherId, onClose }: { teacherId: string | null; onClose: () => void }) {
  const { teachers, center, setTeacherAccess } = useStore();
  const toast = useToast();
  const t = teachers.find((x) => x.id === teacherId);
  const a = t?.access;
  const appUrl = typeof window === 'undefined' ? '/teacher' : `${window.location.origin}/teacher`;
  const text = t ? inviteText(t, center, appUrl) : '';

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      toast('Invite copied');
    } catch {
      toast('Copy didn’t work — select the text instead.', 'error');
    }
  }

  return (
    <Modal open={!!t && !!a?.enabled} onClose={onClose} title="Teacher app access" description={t ? `${t.name} · marks attendance for their own batches` : undefined} size="sm">
      {t && a && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-cream-soft p-4">
            <div className="text-[12px] text-ink-muted">Signs in with</div>
            <div className="num truncate font-semibold text-ink">{a.login}</div>
            <div className="mt-3 flex items-center gap-1 text-[12px] text-ink-muted">
              One-time code
              <InfoTip label="About the code">
                The code works only to activate the app. When we go live the teacher creates their own password at first sign-in — you never need to
                know it. Make a new code if it was shared with the wrong person; the old one stops working.
              </InfoTip>
            </div>
            <div className="num font-display text-3xl font-extrabold tracking-[0.2em] text-ink">{a.code}</div>
            <div className="mt-2 text-[12px] text-ink-muted">
              {a.lastSeenAt ? `Using the app · last seen ${formatDate(localDay(a.lastSeenAt), { year: false })}` : `Invited ${formatDate(a.invitedAt, { year: false })} · not signed in yet`}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {t.phone && (
              <a className="btn-primary btn-sm" href={`https://wa.me/${whatsappNumber(t.phone)}?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">
                <WhatsAppLogo className="h-[18px] w-[18px]" />
                Send on WhatsApp
              </a>
            )}
            {t.email && (
              <a className="btn-ghost btn-sm" href={`mailto:${t.email}?subject=${encodeURIComponent(`Your ${center.name} teacher app access`)}&body=${encodeURIComponent(text)}`}>
                <Mail className="h-4 w-4" strokeWidth={1.8} />
                Email
              </a>
            )}
            <button className="btn-ghost btn-sm" onClick={copy}>
              <Copy className="h-4 w-4" strokeWidth={1.8} />
              Copy
            </button>
          </div>
          <div className="flex items-center justify-between border-t border-ink/[0.07] pt-3 text-[13px]">
            <button
              className="font-medium text-ink-soft hover:text-ink"
              onClick={() => {
                setTeacherAccess(t.id, { ...grantAccess(a.login) });
                toast('New code made — the old one no longer works', 'info');
              }}
            >
              Make a new code
            </button>
            <button
              className="font-medium text-danger hover:underline"
              onClick={() => {
                setTeacherAccess(t.id, null);
                toast(`${t.name} can no longer use the teacher app`, 'info');
                onClose();
              }}
            >
              Turn off access
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}

function TeacherForm({
  open,
  teacher,
  onClose,
  onInvite,
}: {
  open: boolean;
  teacher: Teacher | null;
  onClose: () => void;
  /** Called with the teacher's id when new sign-in details need sending. */
  onInvite: (id: string) => void;
}) {
  const { subjects, saveTeacher, deleteTeacher } = useStore();
  const toast = useToast();
  const [d, setD] = useState({ name: '', designation: '', email: '', phone: '', subjectIds: [] as string[] });
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [app, setApp] = useState(false);
  const [login, setLogin] = useState('');
  useEffect(() => {
    if (open) {
      setApp(!!teacher?.access?.enabled);
      setLogin(teacher?.access?.login ?? '');
      setD({
        name: teacher?.name ?? '',
        designation: teacher?.designation ?? '',
        email: teacher?.email ?? '',
        phone: teacher?.phone ?? '',
        subjectIds: teacher?.subjectIds ?? [],
      });
      setError('');
    }
  }, [open, teacher]);
  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={teacher ? 'Edit teacher' : 'Add teacher'}
        footer={
          <>
            {teacher && (
              <button className="mr-auto text-[13px] font-medium text-danger hover:underline" onClick={() => setConfirm(true)}>
                Remove
              </button>
            )}
            <button className="btn-ghost btn-sm" onClick={onClose}>
              Cancel
            </button>
            <button className="btn-primary btn-sm" form="teacher-form" type="submit">
              Save
            </button>
          </>
        }
      >
        <form
          id="teacher-form"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!d.name.trim()) return setError('Enter a name.');
            const signIn = (login || d.email || d.phone).trim();
            if (app && !isValidLogin(signIn)) return setError('For app access, add an email or a 10-digit mobile number to sign in with.');
            const prev = teacher?.access;
            // Keep the current code unless access is new, was off, or the sign-in changed.
            const fresh = app && !(prev?.enabled && sameLogin(prev.login, signIn));
            const access = app ? (fresh ? grantAccess(signIn) : prev) : prev ? { ...prev, enabled: false } : undefined;
            const saved = saveTeacher({ id: teacher?.id, ...d, access });
            toast(teacher ? 'Teacher updated' : `${d.name.trim()} added`);
            onClose();
            if (fresh) onInvite(saved.id);
          }}
        >
          <Field label="Name" error={error} className="sm:col-span-2">
            <input autoFocus className="input" value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} placeholder="e.g. Ms. Keerthi Sundaram" />
          </Field>
          <Field label="Role" className="sm:col-span-2">
            <input className="input" value={d.designation} onChange={(e) => setD({ ...d, designation: e.target.value })} placeholder="e.g. Senior Faculty" />
          </Field>
          <Field label="Phone">
            <input className="input" inputMode="tel" value={d.phone} onChange={(e) => setD({ ...d, phone: e.target.value })} />
          </Field>
          <Field label="Email">
            <input className="input" type="email" value={d.email} onChange={(e) => setD({ ...d, email: e.target.value })} />
          </Field>
          <div className="sm:col-span-2">
            <span className="label">Subjects</span>
            <div className="flex flex-wrap gap-2">
              {subjects.map((s) => {
                const on = d.subjectIds.includes(s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setD({ ...d, subjectIds: on ? d.subjectIds.filter((x) => x !== s.id) : [...d.subjectIds, s.id] })}
                    className={`pill border px-3 py-1 text-[13px] ${on ? 'border-brand bg-brand text-white' : 'border-ink/15 text-ink-soft hover:border-ink/30'}`}
                  >
                    {on && <Check className="h-3 w-3" strokeWidth={2.4} />}
                    {s.name}
                  </button>
                );
              })}
              {subjects.length === 0 && <span className="text-[13px] text-ink-muted">Add subjects first.</span>}
            </div>
          </div>
          <div className="rounded-2xl border border-ink/10 p-3.5 sm:col-span-2">
            <label className="flex items-start gap-3">
              <input type="checkbox" className="mt-0.5 h-4 w-4 accent-brand" checked={app} onChange={(e) => setApp(e.target.checked)} />
              <span className="text-sm">
                <span className="flex items-center gap-1 font-semibold text-ink">
                  Teacher app access
                  <InfoTip label="About the teacher app">
                    The teacher signs in on their Android phone and marks attendance only for their own batches — no access to fees, other
                    teachers or settings. You don’t set a password: we send them a one-time code and they create their own password.
                  </InfoTip>
                </span>
                <span className="block text-[13px] text-ink-muted">Mark attendance from their phone. You’ll get a one-time code to send them.</span>
              </span>
            </label>
            {app && (
              <Field label="Signs in with" hint="Their email or mobile number" className="mt-3">
                <input className="input" value={login} onChange={(e) => setLogin(e.target.value)} placeholder={d.email || d.phone || 'name@gmail.com or 98xxx xxxxx'} />
              </Field>
            )}
          </div>
        </form>
      </Modal>
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title={`Remove ${teacher?.name}?`}
        message="Their batches will show “No teacher” until you assign someone else."
        confirmLabel="Remove"
        onConfirm={() => {
          if (!teacher) return;
          deleteTeacher(teacher.id);
          toast('Teacher removed', 'info');
          onClose();
        }}
      />
    </>
  );
}

/* ------------------------------- Academic years ------------------------------ */

export function AcademicYearsView() {
  const { center, allExams, markIndex, students, setActiveYear, addYear, statusOf } = useStore();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const current = academicYearFor(todayISO());
  const start = Number(center.academicYears[0]?.slice(0, 4) || current.slice(0, 4));
  const suggestion = `${start + 1}–${String((start + 2) % 100).padStart(2, '0')}`;
  const [value, setValue] = useState(suggestion);
  const [error, setError] = useState('');

  return (
    <div>
      <PageHeader
        title="Academic years"
        description="Exams belong to a year. Switch years to see past results."
        actions={
          <button
            className="btn-primary btn-sm"
            onClick={() => {
              setValue(suggestion);
              setError('');
              setOpen(true);
            }}
          >
            <Plus className="h-4 w-4" strokeWidth={2} />
            Add year
          </button>
        }
      />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
        {center.academicYears.map((y) => {
          const ex = allExams.filter((e) => e.academicYear === y);
          const done = ex.filter((e) => hasResults(statusOf(e.id)));
          const avg = averageOf(done.map((e) => examStats(e, markIndex, students, center).average));
          const active = y === center.activeYear;
          return (
            <div key={y} className={`card card-pad ${active ? 'border-ink' : ''}`}>
              <div className="flex items-start justify-between">
                <div>
                  <CalendarRange className="h-5 w-5 text-ink" strokeWidth={1.6} />
                  <h3 className="num mt-3 font-display text-xl font-bold tracking-tight">{y}</h3>
                  <p className="text-[12px] text-ink-muted">{y === current ? 'Current session' : y < current ? 'Past session' : 'Next session'}</p>
                </div>
                {active ? (
                  <span className="pill-green">
                    <Check className="h-3 w-3" strokeWidth={2.4} />
                    Viewing
                  </span>
                ) : (
                  <button
                    className="btn-ghost btn-sm"
                    onClick={() => {
                      setActiveYear(y);
                      toast(`Now viewing ${y}`, 'info');
                    }}
                  >
                    View
                  </button>
                )}
              </div>
              <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-ink/[0.07] pt-3 text-center">
                <div>
                  <dt className="text-[11px] text-ink-muted">Exams</dt>
                  <dd className="num font-semibold">{ex.length}</dd>
                </div>
                <div>
                  <dt className="text-[11px] text-ink-muted">With results</dt>
                  <dd className="num font-semibold">{done.length}</dd>
                </div>
                <div>
                  <dt className="text-[11px] text-ink-muted">Average</dt>
                  <dd className="num font-semibold">{avg === null ? '—' : `${avg}%`}</dd>
                </div>
              </dl>
            </div>
          );
        })}
      </div>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Add academic year"
        size="sm"
        footer={
          <>
            <button className="btn-ghost btn-sm" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button className="btn-primary btn-sm" form="year-form" type="submit">
              Add
            </button>
          </>
        }
      >
        <form
          id="year-form"
          onSubmit={(e) => {
            e.preventDefault();
            const r = addYear(value);
            if (!r.ok) return setError(r.message);
            toast(`${value} added`);
            setOpen(false);
          }}
        >
          <Field label="Year" error={error} hint="Sessions run June to May, e.g. 2027–28.">
            <input autoFocus className="input num" value={value} onChange={(e) => setValue(e.target.value)} />
          </Field>
        </form>
      </Modal>
    </div>
  );
}
