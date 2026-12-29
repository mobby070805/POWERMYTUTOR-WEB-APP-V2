'use client';

import { Archive, ArchiveRestore, ArrowDown, ArrowUp, Copy, Download, ExternalLink, Pencil, Plus, RotateCcw, Sparkles, Trash2, Upload } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { WhatsAppSettings } from '@/components/messaging/WhatsAppSettings';
import { AccountSection } from '@/components/settings/AccountSection';
import { BillingSection } from '@/components/settings/BillingSection';
import { BrandingSection } from '@/components/settings/BrandingSection';
import { IntegrationsSection } from '@/components/settings/IntegrationsSection';
import { ConfirmDialog, Modal } from '@/components/ui/Modal';
import { InfoTip } from '@/components/ui/InfoTip';
import { CardHeader, Field, PageHeader } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';
import { downloadFile, slugify, todayISO } from '@/lib/format';
import { EXAM_TYPE_PRESETS } from '@/lib/seed';
import { isValidBackup, useStore } from '@/lib/store';
import { LEVEL_SYSTEMS, useTerms } from '@/lib/terms';
import { useAcademyMode } from '@/lib/appApi';
import type { AssessmentGroup, BillingSettings, Center, CenterType, GradingScale, SendChannel } from '@/lib/types';

const SECTIONS = [
  { id: 'profile', label: 'Center profile' },
  { id: 'account', label: 'Account & sign-in' },
  { id: 'billing', label: 'Billing' },
  { id: 'branding', label: 'Branding' },
  { id: 'grading', label: 'Grading' },
  { id: 'groups', label: 'Exam types' },
  { id: 'fees', label: 'Fees & invoices' },
  { id: 'whatsapp', label: 'WhatsApp messaging' },
  { id: 'integrations', label: 'Integrations' },
  { id: 'portal', label: 'Parent portal' },
  { id: 'data', label: 'Data & backup' },
];

export function SettingsView() {
  // Football, karate, dance…: no grading or exam types (as in the phone app).
  const mode = useAcademyMode();
  const marks = !mode || mode.marks;
  const sections = SECTIONS.filter((s) => marks || (s.id !== 'grading' && s.id !== 'groups'));
  useEffect(() => {
    // The store renders after mount, so the browser's own hash jump misses; do it once content exists.
    const jump = () => {
      const id = window.location.hash.slice(1);
      if (id) document.getElementById(id)?.scrollIntoView({ block: 'start' });
    };
    const t = setTimeout(jump, 50);
    window.addEventListener('hashchange', jump);
    return () => {
      clearTimeout(t);
      window.removeEventListener('hashchange', jump);
    };
  }, []);

  return (
    <div>
      <PageHeader title="Settings" description={marks ? 'Center details, grading rules, exam types, parent portal and backups.' : undefined} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[200px_1fr]">
        <nav className="hidden lg:block" aria-label="Settings sections">
          <ul className="sticky top-24 space-y-0.5">
            {sections.map((s) => (
              <li key={s.id}>
                <a href={`#${s.id}`} className="block rounded-full px-3.5 py-2 text-[13.5px] font-medium text-ink-soft hover:bg-ink/[0.05] hover:text-ink">
                  {s.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="min-w-0 space-y-4">
          <ProfileSection />
          <AccountSection />
          <BillingSection />
          <BrandingSection />
          {marks && <GradingSection />}
          {marks && <GroupsSection />}
          <FeesSection />
          <WhatsAppSettings />
          <IntegrationsSection />
          <PortalSection />
          <DataSection />
        </div>
      </div>
    </div>
  );
}

function ProfileSection() {
  const { center, updateCenter } = useStore();
  const toast = useToast();
  const [d, setD] = useState<Center>(center);
  const [error, setError] = useState('');
  useEffect(() => setD(center), [center]);
  const set = <K extends keyof Center>(k: K, v: Center[K]) => setD((p) => ({ ...p, [k]: v }));
  const changed = JSON.stringify(d) !== JSON.stringify(center);

  return (
    <section id="profile" className="card card-pad scroll-mt-24">
      <CardHeader title="Center profile" sub="Printed on report cards and result sheets." />
      <form
        className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!d.name.trim()) return setError('Center name is required.');
          setError('');
          const levelLabel = d.levelLabel.trim() || 'Class';
          updateCenter({
            ...d,
            name: d.name.trim(),
            code: d.code.trim().toUpperCase(),
            levelLabel,
            levelLabelPlural: d.levelLabelPlural.trim() || `${levelLabel}s`,
          });
          toast('Center profile saved');
        }}
      >
        <Field label="Center name" error={error} className="sm:col-span-2">
          <input className="input" value={d.name} onChange={(e) => set('name', e.target.value)} />
        </Field>
        <Field label="Short code">
          <input className="input uppercase" value={d.code} maxLength={6} onChange={(e) => set('code', e.target.value)} />
        </Field>
        <Field label="Type">
          <select className="select" value={d.type} onChange={(e) => set('type', e.target.value as CenterType)}>
            <option value="tuition_center">Tuition center</option>
            <option value="coaching_institute">Coaching institute</option>
            <option value="academy">Academy</option>
            <option value="test_prep">Test prep</option>
          </select>
        </Field>
        <div className="sm:col-span-2">
          <Field
            label="Levels are called"
            info="India usually says Class (or Standard), the US and Gulf say Grade, the UK and Australia say Year. Every screen, report card and the parent portal uses the word you pick here. Renaming the levels themselves (e.g. Class 8 → Grade 8) is done in Classes & batches."
          >
            <select
              className="select"
              value={LEVEL_WORDS.some((w) => w.label === d.levelLabel) ? d.levelLabel : CUSTOM_WORD}
              onChange={(e) => {
                const w = LEVEL_WORDS.find((x) => x.label === e.target.value);
                setD((p) => ({ ...p, levelLabel: w ? w.label : '', levelLabelPlural: w ? w.plural : '' }));
              }}
            >
              {LEVEL_WORDS.map((w) => (
                <option key={w.label} value={w.label}>
                  {w.label} — {w.where}
                </option>
              ))}
              <option value={CUSTOM_WORD}>Something else…</option>
            </select>
          </Field>
          {!LEVEL_WORDS.some((w) => w.label === d.levelLabel) && (
            <div className="mt-3 grid grid-cols-2 gap-3">
              <Field label="One">
                <input className="input" value={d.levelLabel} onChange={(e) => set('levelLabel', e.target.value)} placeholder="Level" />
              </Field>
              <Field label="Many">
                <input
                  className="input"
                  value={d.levelLabelPlural}
                  onChange={(e) => set('levelLabelPlural', e.target.value)}
                  placeholder={d.levelLabel ? `${d.levelLabel}s` : 'Levels'}
                />
              </Field>
            </div>
          )}
        </div>
        <Field label="Director / owner">
          <input className="input" value={d.directorName} onChange={(e) => set('directorName', e.target.value)} placeholder="Shown in your greeting" />
        </Field>
        <Field label="Phone">
          <input className="input" inputMode="tel" value={d.phone} onChange={(e) => set('phone', e.target.value)} />
        </Field>
        <Field label="Email">
          <input className="input" type="email" value={d.email} onChange={(e) => set('email', e.target.value)} />
        </Field>
        <Field label="City">
          <input className="input" value={d.city} onChange={(e) => set('city', e.target.value)} />
        </Field>
        <Field label="Address" className="sm:col-span-2">
          <input className="input" value={d.address} onChange={(e) => set('address', e.target.value)} />
        </Field>
        <div className="flex justify-end gap-2 sm:col-span-2">
          {changed && (
            <button type="button" className="btn-ghost btn-sm" onClick={() => setD(center)}>
              Discard
            </button>
          )}
          <button className="btn-primary btn-sm" type="submit" disabled={!changed}>
            Save profile
          </button>
        </div>
      </form>
    </section>
  );
}

function GradingSection() {
  const { center, updateCenter } = useStore();
  const toast = useToast();
  const [scale, setScale] = useState<GradingScale>(center.gradingScale);
  const [pass, setPass] = useState(String(center.passPercent));
  const [attention, setAttention] = useState(String(center.attentionPercent));
  const [attendance, setAttendance] = useState(String(center.attendanceAlertPercent));
  const [error, setError] = useState('');
  useEffect(() => {
    setScale(center.gradingScale);
    setPass(String(center.passPercent));
    setAttention(String(center.attentionPercent));
    setAttendance(String(center.attendanceAlertPercent));
  }, [center]);

  const rows: { key: keyof GradingScale; grade: string }[] = [
    { key: 'aPlus', grade: 'A+' },
    { key: 'a', grade: 'A' },
    { key: 'bPlus', grade: 'B+' },
    { key: 'b', grade: 'B' },
    { key: 'c', grade: 'C' },
  ];

  function save(e: React.FormEvent) {
    e.preventDefault();
    const vals = rows.map((r) => scale[r.key]);
    if (vals.some((v) => !Number.isFinite(v) || v < 0 || v > 100)) return setError('Cut-offs must be between 0 and 100.');
    if (vals.some((v, i) => i > 0 && v >= vals[i - 1])) return setError('Each grade’s cut-off must be lower than the one above it.');
    const p = Number(pass);
    const a = Number(attention);
    const at = Number(attendance);
    if (![p, a, at].every((v) => v >= 0 && v <= 100)) return setError('Percentages must be between 0 and 100.');
    setError('');
    updateCenter({ gradingScale: scale, passPercent: p, attentionPercent: a, attendanceAlertPercent: at });
    toast('Grading rules saved — all scores updated');
  }

  return (
    <section id="grading" className="card card-pad scroll-mt-24">
      <CardHeader title="Grading" sub="Changes apply to every exam, chart and report card instantly." />
      <form onSubmit={save} className="mt-5">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Field label="Pass mark (%)">
            <input className="input num" inputMode="numeric" value={pass} onChange={(e) => setPass(e.target.value.replace(/[^\d.]/g, ''))} />
          </Field>
          <Field label="Flag students below (%)" hint="Shown in Needs attention">
            <input className="input num" inputMode="numeric" value={attention} onChange={(e) => setAttention(e.target.value.replace(/[^\d.]/g, ''))} />
          </Field>
          <Field label="Flag attendance below (%)" hint="Shown in Weak students">
            <input className="input num" inputMode="numeric" value={attendance} onChange={(e) => setAttendance(e.target.value.replace(/[^\d.]/g, ''))} />
          </Field>
        </div>
        <div className="mt-5">
          <span className="label">Grade cut-offs (minimum %)</span>
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
            {rows.map((r) => (
              <label key={r.key} className="rounded-2xl border border-ink/10 p-3 text-center">
                <span className="block font-display text-base font-bold">{r.grade}</span>
                <input
                  className="input num mt-2 h-9 text-center"
                  inputMode="numeric"
                  value={scale[r.key]}
                  onChange={(e) => setScale({ ...scale, [r.key]: Number(e.target.value.replace(/[^\d.]/g, '')) })}
                  aria-label={`${r.grade} minimum`}
                />
              </label>
            ))}
            <div className="rounded-2xl border border-dashed border-ink/15 p-3 text-center">
              <span className="block font-display text-base font-bold">D</span>
              <span className="mt-2 block text-[12px] leading-9 text-ink-muted">below {scale.c}</span>
            </div>
          </div>
        </div>
        {error && <p className="mt-3 text-[13px] text-danger">{error}</p>}
        <div className="mt-5 flex justify-end">
          <button className="btn-primary btn-sm" type="submit">
            Save grading
          </button>
        </div>
      </form>
    </section>
  );
}

function GroupsSection() {
  const { groups, allExams, saveGroup, deleteGroup, moveGroup } = useStore();
  const terms = useTerms();
  const toast = useToast();
  const [edit, setEdit] = useState<{ open: boolean; group: AssessmentGroup | null }>({ open: false, group: null });
  const [remove, setRemove] = useState<AssessmentGroup | null>(null);
  const taken = new Set(groups.map((g) => g.name.trim().toLowerCase()));
  const presets = EXAM_TYPE_PRESETS.filter((p) => !taken.has(p.name.toLowerCase()));

  return (
    <section id="groups" className="card card-pad scroll-mt-24">
      <CardHeader
        title={
          <span className="flex items-center gap-1">
            Exam types
            <InfoTip label="What is an exam type?">
              A kind of test you hold again and again — Weekly test, Unit test, Half-yearly. Each exam you schedule belongs to one type, so results can be
              compared type by type and the dashboard tracks how many of each are done against your plan.
            </InfoTip>
          </span>
        }
        sub="Use your center’s own names — Weekly test, Unit test, Half-yearly, or anything else. Rename them any time; past exams follow."
        action={
          <button className="btn-ghost btn-sm" onClick={() => setEdit({ open: true, group: null })}>
            <Plus className="h-4 w-4" strokeWidth={1.8} />
            Add
          </button>
        }
      />
      {presets.length > 0 && (
        <div className="mt-4">
          <span className="label">Quick add</span>
          <div className="flex flex-wrap gap-1.5">
            {presets.map((p) => (
              <button
                key={p.name}
                className="pill border border-dashed border-ink/20 px-3 py-1 text-[13px] text-ink-soft hover:border-ink/40 hover:text-ink"
                onClick={() => {
                  saveGroup(p);
                  toast(`${p.name} added`);
                }}
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={1.8} />
                {p.name}
              </button>
            ))}
          </div>
        </div>
      )}
      <ul className="mt-4 divide-y divide-ink/[0.07] rounded-2xl border border-ink/10">
        {groups.length === 0 && <li className="p-6 text-center text-sm text-ink-muted">No exam types yet — add your own or tap a quick-add name above.</li>}
        {groups.map((g, i) => {
          const used = allExams.filter((e) => e.groupId === g.id).length;
          const archived = g.status === 'archived';
          return (
            <li key={g.id} className={`flex items-center gap-3 px-3 py-3 sm:px-4 ${archived ? 'opacity-55' : ''}`}>
              <span className="step-dot">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-ink">{g.name}</span>
                  <span className="num text-[11px] text-ink-muted">{g.code}</span>
                  {archived && <span className="pill-muted">Archived</span>}
                </div>
                <p className="truncate text-[12px] text-ink-muted">
                  {g.description ? `${g.description} · ` : ''}
                  {g.targetCount} planned per {terms.level} · {used} scheduled
                </p>
              </div>
              <div className="flex shrink-0 items-center">
                <button className="icon-btn h-8 w-8" onClick={() => moveGroup(g.id, -1)} disabled={i === 0} aria-label="Move up">
                  <ArrowUp className="h-4 w-4" strokeWidth={1.8} />
                </button>
                <button className="icon-btn h-8 w-8" onClick={() => moveGroup(g.id, 1)} disabled={i === groups.length - 1} aria-label="Move down">
                  <ArrowDown className="h-4 w-4" strokeWidth={1.8} />
                </button>
                <button className="icon-btn h-8 w-8" onClick={() => setEdit({ open: true, group: g })} aria-label={`Edit ${g.name}`}>
                  <Pencil className="h-4 w-4" strokeWidth={1.8} />
                </button>
                <button
                  className="icon-btn h-8 w-8"
                  onClick={() => {
                    saveGroup({ ...g, status: archived ? 'active' : 'archived' });
                    toast(archived ? `${g.name} restored` : `${g.name} archived — past exams keep it`, 'info');
                  }}
                  aria-label={archived ? 'Restore' : 'Archive'}
                  title={archived ? 'Restore' : 'Archive'}
                >
                  {archived ? <ArchiveRestore className="h-4 w-4" strokeWidth={1.8} /> : <Archive className="h-4 w-4" strokeWidth={1.8} />}
                </button>
                {used === 0 && (
                  <button className="icon-btn h-8 w-8 hover:text-danger" onClick={() => setRemove(g)} aria-label="Delete">
                    <Trash2 className="h-4 w-4" strokeWidth={1.8} />
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <GroupForm open={edit.open} group={edit.group} onClose={() => setEdit({ open: false, group: null })} />
      <ConfirmDialog
        open={!!remove}
        onClose={() => setRemove(null)}
        title={`Delete ${remove?.name}?`}
        message="No exams use this type, so nothing else changes."
        onConfirm={() => {
          if (!remove) return;
          const r = deleteGroup(remove.id);
          toast(r.ok ? 'Exam type deleted' : r.message, r.ok ? 'info' : 'error');
        }}
      />
    </section>
  );
}

function GroupForm({ open, group, onClose }: { open: boolean; group: AssessmentGroup | null; onClose: () => void }) {
  const { saveGroup } = useStore();
  const terms = useTerms();
  const toast = useToast();
  const [d, setD] = useState({ name: '', code: '', description: '', targetCount: '10' });
  const [error, setError] = useState('');
  useEffect(() => {
    if (open) {
      setD({
        name: group?.name ?? '',
        code: group?.code ?? '',
        description: group?.description ?? '',
        targetCount: String(group?.targetCount ?? 10),
      });
      setError('');
    }
  }, [open, group]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={group ? 'Edit exam type' : 'Add exam type'}
      size="sm"
      footer={
        <>
          <button className="btn-ghost btn-sm" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary btn-sm" form="group-form" type="submit">
            Save
          </button>
        </>
      }
    >
      <form
        id="group-form"
        className="grid grid-cols-2 gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!d.name.trim()) return setError('Enter a name.');
          saveGroup({ id: group?.id, name: d.name, code: d.code, description: d.description, targetCount: Math.max(1, Number(d.targetCount) || 1) });
          toast(group ? 'Group updated' : `${d.name.trim()} added`);
          onClose();
        }}
      >
        <Field label="Name" error={error} className="col-span-2">
          <input autoFocus className="input" value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} placeholder="e.g. Weekly tests" />
        </Field>
        <Field label="Code">
          <input className="input uppercase" value={d.code} maxLength={8} onChange={(e) => setD({ ...d, code: e.target.value })} placeholder="WT" />
        </Field>
        <Field label={`Planned per ${terms.level}`} hint="Per academic year">
          <input className="input num" inputMode="numeric" value={d.targetCount} onChange={(e) => setD({ ...d, targetCount: e.target.value.replace(/\D/g, '') })} />
        </Field>
        <Field label="Description" className="col-span-2">
          <input className="input" value={d.description} onChange={(e) => setD({ ...d, description: e.target.value })} placeholder="e.g. Chapter-wise tests" />
        </Field>
      </form>
    </Modal>
  );
}

const CUSTOM_WORD = '__custom__';
/** One entry per word (Class appears once even though India writes it two ways). */
const LEVEL_WORDS = LEVEL_SYSTEMS.filter((s, i, all) => all.findIndex((x) => x.label === s.label) === i).map((s) => ({
  label: s.label,
  plural: s.plural,
  where: s.id === 'class-roman' ? 'India' : s.where.split(' — ')[0],
}));

const HOST_RE = /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/;

function FeesSection() {
  const { center, updateCenter } = useStore();
  const toast = useToast();
  const [b, setB] = useState<BillingSettings>(center.billing);
  const [error, setError] = useState('');
  useEffect(() => setB(center.billing), [center]);
  const changed = JSON.stringify(b) !== JSON.stringify(center.billing);
  const toggle = (c: SendChannel) => setB((p) => ({ ...p, channels: p.channels.includes(c) ? p.channels.filter((x) => x !== c) : [...p.channels, c] }));

  return (
    <section id="fees" className="scroll-mt-24 card card-pad">
      <CardHeader title="Fees & invoices" sub="When monthly invoices go out, how parents get them, and how they pay." />
      <form
        className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!b.channels.length) return setError('Pick at least one way to send invoices.');
          if (b.upiId && !/^[\w.-]{2,}@[a-z]{2,}$/i.test(b.upiId.trim())) return setError('A UPI ID looks like name@bank, e.g. yourcenter@okicici.');
          setError('');
          updateCenter({ billing: { ...b, upiId: b.upiId.trim(), prefix: b.prefix.trim().toUpperCase() || center.code, note: b.note.trim() } });
          toast('Fee settings saved');
        }}
      >
        <Field label="Billing day" hint="Invoices are dated this day every month" info="Days 29–31 aren’t offered so every month, including February, has the date.">
          <select className="select" value={b.day} onChange={(e) => setB({ ...b, day: Number(e.target.value) })}>
            {Array.from({ length: 28 }, (_, i) => (
              <option key={i} value={i + 1}>
                {i + 1}
                {[1, 21].includes(i + 1) ? 'st' : [2, 22].includes(i + 1) ? 'nd' : [3, 23].includes(i + 1) ? 'rd' : 'th'} of every month
              </option>
            ))}
          </select>
        </Field>
        <Field label="Payment due after" hint="Unpaid after this shows as overdue">
          <select className="select" value={b.dueDays} onChange={(e) => setB({ ...b, dueDays: Number(e.target.value) })}>
            {[0, 3, 5, 7, 10, 15, 20, 30].map((d) => (
              <option key={d} value={d}>
                {d === 0 ? 'Same day' : `${d} days`}
              </option>
            ))}
          </select>
        </Field>

        <div className="sm:col-span-2">
          <span className="label flex items-center gap-1">
            Send invoices by
            <InfoTip label="Which channels to use">
              <span className="block">
                <span className="font-semibold text-white">WhatsApp</span> — what parents in India actually read. Recommended for every center.
              </span>
              <span className="mt-1.5 block">
                <span className="font-semibold text-white">Email</span> — a proper record for parents who need receipts (e.g. for tax or employer
                reimbursement).
              </span>
              <span className="mt-1.5 block">Turn on both; each message carries your UPI ID so parents can pay straight away.</span>
            </InfoTip>
          </span>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['whatsapp', 'WhatsApp'],
                ['email', 'Email'],
              ] as const
            ).map(([c, l]) => (
              <button
                key={c}
                type="button"
                aria-pressed={b.channels.includes(c)}
                onClick={() => toggle(c)}
                className={`pill border px-3 py-1 text-[13px] ${b.channels.includes(c) ? 'border-brand bg-brand text-white' : 'border-ink/15 text-ink-soft hover:border-ink/30'}`}
              >
                {l}
              </button>
            ))}
          </div>
        </div>

        <label className="flex items-start gap-3 rounded-2xl border border-ink/10 p-3.5 sm:col-span-2">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[#1C1917]" checked={b.autoCreate} onChange={(e) => setB({ ...b, autoCreate: e.target.checked })} />
          <span className="text-sm">
            <span className="font-semibold text-ink">Create invoices automatically on the billing day</span>
            <span className="block text-[13px] text-ink-muted">
              Every active student gets their batch’s monthly fee. New joiners are added as they come in. Turn off to create them yourself from the Fees page.
            </span>
          </span>
        </label>

        <Field label="UPI ID" hint="Shown on invoices and in messages" info="Parents can pay to this from any UPI app (GPay, PhonePe, Paytm). Use your business UPI ID so payments land in the center’s account.">
          <input className="input num" value={b.upiId} onChange={(e) => setB({ ...b, upiId: e.target.value })} placeholder="yourcenter@okicici" />
        </Field>
        <Field label="Invoice number starts with" hint={`e.g. ${(b.prefix || center.code).toUpperCase()}-2610-001`}>
          <input className="input uppercase" maxLength={8} value={b.prefix} onChange={(e) => setB({ ...b, prefix: e.target.value })} placeholder={center.code} />
        </Field>
        <Field label="Note printed on every invoice (optional)" className="sm:col-span-2">
          <textarea
            className="input min-h-[64px]"
            value={b.note}
            onChange={(e) => setB({ ...b, note: e.target.value })}
            placeholder="e.g. GSTIN, bank details, or “Fees once paid are not refundable.”"
          />
        </Field>
        {error && <p className="text-[13px] text-danger sm:col-span-2">{error}</p>}
        <div className="flex justify-end gap-2 sm:col-span-2">
          {changed && (
            <button type="button" className="btn-ghost btn-sm" onClick={() => setB(center.billing)}>
              Discard
            </button>
          )}
          <button className="btn-primary btn-sm" type="submit" disabled={!changed}>
            Save fee settings
          </button>
        </div>
      </form>
    </section>
  );
}

function PortalSection() {
  const { center, updateCenter } = useStore();
  const toast = useToast();
  const [domain, setDomain] = useState(center.portalDomain);
  const [error, setError] = useState('');
  useEffect(() => setDomain(center.portalDomain), [center]);
  const clean = domain.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  const url = center.portalDomain ? `https://${center.portalDomain}` : '';
  const snippet = url
    ? `<a href="${url}" style="display:inline-block;padding:10px 20px;border-radius:999px;background:#1C1917;color:#fff;font-weight:600;text-decoration:none">Parents login</a>`
    : '';

  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast(`${what} copied`);
    } catch {
      toast('Copy didn’t work — select the text and copy it instead.', 'error');
    }
  }

  return (
    <section id="portal" className="card card-pad scroll-mt-24">
      <CardHeader
        title="Parent portal"
        sub="Parents tap “Parents login” on your website and see their own child’s marks, attendance and upcoming exams — nothing about other students."
        action={
          <a href="/parent" target="_blank" rel="noopener" className="btn-ghost btn-sm">
            <ExternalLink className="h-4 w-4" strokeWidth={1.8} />
            Preview
          </a>
        }
      />
      <form
        className="mt-5 flex flex-col gap-2 sm:flex-row sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          if (clean && (!HOST_RE.test(clean) || !clean.startsWith('parents.'))) return setError('Use an address that starts with parents. — e.g. parents.yourcenter.com');
          setError('');
          updateCenter({ portalDomain: clean });
          toast(clean ? 'Portal address saved' : 'Portal address removed');
        }}
      >
        <Field label="Portal address" error={error} hint="Starts with parents. and ends with your website’s domain" className="flex-1">
          <input className="input" value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="parents.yourcenter.com" inputMode="url" />
        </Field>
        <button className="btn-primary btn-sm sm:mb-[22px]" type="submit" disabled={clean === center.portalDomain}>
          Save
        </button>
      </form>

      <ol className="mt-5 space-y-4">
        <li className="flex gap-3">
          <span className="step-dot">1</span>
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-semibold text-ink">Point the address at Power My Tutor</p>
            <p className="mt-0.5 text-[13px] text-ink-muted">
              In your domain settings (GoDaddy, Hostinger…), add a <span className="font-semibold text-ink">CNAME</span> record named{' '}
              <span className="num font-semibold text-ink">{center.portalDomain ? center.portalDomain.split('.')[0] : 'parents'}</span>. We’ll give you
              the value to paste when your account goes live.
            </p>
          </div>
        </li>
        <li className="flex gap-3">
          <span className="step-dot">2</span>
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-semibold text-ink">Add a “Parents login” button to your website</p>
            {snippet ? (
              <>
                <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-all rounded-xl bg-cream-soft p-3 text-[12px] text-ink-soft">{snippet}</pre>
                <button className="btn-ghost btn-sm mt-2" onClick={() => copy(snippet, 'Button code')}>
                  <Copy className="h-4 w-4" strokeWidth={1.8} />
                  Copy button code
                </button>
              </>
            ) : (
              <p className="mt-0.5 text-[13px] text-ink-muted">Save a portal address first and the button code appears here.</p>
            )}
          </div>
        </li>
        <li className="flex gap-3">
          <span className="step-dot">3</span>
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-semibold text-ink">Tell parents how to sign in</p>
            <p className="mt-0.5 text-[13px] text-ink-muted">
              Their mobile number (as saved on the student) and the child’s student ID, e.g. <span className="num">STU-1024</span>. Parents with two
              children at your center see both.
            </p>
          </div>
        </li>
      </ol>
      <p className="mt-5 rounded-2xl bg-cream-soft p-3.5 text-[13px] text-ink-soft">
        <span className="font-semibold text-ink">Before launch: </span>
        your data is still saved only in this browser, so parents on their own phones can sign in once the app is online with its database (roadmap
        phase 1). Use <span className="font-semibold text-ink">Preview</span> to see exactly what they’ll get.
      </p>
    </section>
  );
}

function DataSection() {
  const router = useRouter();
  const { data, center, replaceData, resetSample, startFresh } = useStore();
  const toast = useToast();
  const [confirm, setConfirm] = useState(false);
  const [fresh, setFresh] = useState(false);
  const [freshName, setFreshName] = useState('');

  async function importFile(f: File | undefined) {
    if (!f) return;
    try {
      const parsed = JSON.parse(await f.text());
      if (!isValidBackup(parsed)) throw new Error('invalid');
      replaceData(parsed);
      toast(`Backup restored — ${parsed.centers.length} centers, ${parsed.students.length} students`);
    } catch {
      toast('That file isn’t a Power My Tutor backup.', 'error');
    }
  }

  return (
    <section id="data" className="card card-pad scroll-mt-24">
      <CardHeader title="Data & backup" sub="Everything is saved to your account on our server, separate from every other center. Download a copy any time." />
      {data.sample && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-ink/10 bg-cream-soft p-4">
          <div>
            <div className="font-display font-bold">You’re exploring sample data</div>
            <div className="text-[13px] text-ink-muted">Ready to use it for real? Start fresh with your own center.</div>
          </div>
          <button className="btn-primary btn-sm" onClick={() => setFresh(true)}>
            Start fresh
          </button>
        </div>
      )}
      <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <button
          className="card-link flex flex-col items-start p-4 text-left"
          onClick={() => downloadFile(`${slugify(center.name)}-backup-${todayISO()}.json`, JSON.stringify(data, null, 2), 'application/json')}
        >
          <Download className="h-5 w-5 text-ink" strokeWidth={1.6} />
          <span className="mt-3 text-sm font-semibold">Download backup</span>
          <span className="text-[12px] text-ink-muted">All centers, as a .json file</span>
        </button>
        <label className="card-link flex cursor-pointer flex-col items-start p-4 text-left">
          <Upload className="h-5 w-5 text-ink" strokeWidth={1.6} />
          <span className="mt-3 text-sm font-semibold">Restore backup</span>
          <span className="text-[12px] text-ink-muted">Replaces your account’s data</span>
          <input type="file" accept="application/json,.json" className="hidden" onChange={(e) => importFile(e.target.files?.[0])} />
        </label>
        {process.env.NODE_ENV !== 'production' && (
          <button className="card-link flex flex-col items-start p-4 text-left" onClick={() => setConfirm(true)}>
            <RotateCcw className="h-5 w-5 text-ink" strokeWidth={1.6} />
            <span className="mt-3 text-sm font-semibold">Load sample data</span>
            <span className="text-[12px] text-ink-muted">Development only — replaces your data</span>
          </button>
        )}
        <button className="card-link flex flex-col items-start p-4 text-left" onClick={() => setFresh(true)}>
          <Sparkles className="h-5 w-5 text-ink" strokeWidth={1.6} />
          <span className="mt-3 text-sm font-semibold">Start fresh</span>
          <span className="text-[12px] text-ink-muted">Erase everything; one empty center</span>
        </button>
      </div>
      <Modal
        open={fresh}
        onClose={() => setFresh(false)}
        title="Start fresh"
        description="Everything in your account is erased and replaced by one empty center. Download a backup first if you need it."
        size="sm"
        footer={
          <>
            <button className="btn-ghost btn-sm" onClick={() => setFresh(false)}>
              Cancel
            </button>
            <button className="btn-danger btn-sm" type="submit" form="fresh-form" disabled={!freshName.trim()}>
              Erase and start
            </button>
          </>
        }
      >
        <form
          id="fresh-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!freshName.trim()) return;
            startFresh(freshName.trim());
            setFresh(false);
            toast(`${freshName.trim()} is ready — follow the setup steps on your dashboard`);
            router.push('/dashboard');
          }}
        >
          <Field label="Your center’s name">
            <input autoFocus className="input" value={freshName} onChange={(e) => setFreshName(e.target.value)} placeholder="e.g. Bright Minds Tuition" />
          </Field>
        </form>
      </Modal>
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Replace everything with sample data?"
        message="All centers, students, exams and marks in your account will be replaced. Download a backup first if you need it."
        confirmLabel="Replace"
        onConfirm={() => {
          resetSample();
          toast('Sample data loaded', 'info');
        }}
      />
    </section>
  );
}
