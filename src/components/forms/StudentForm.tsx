'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { WhatsAppLogo } from '@/components/ui/WhatsAppLogo';
import { Field } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';
import { todayISO } from '@/lib/format';
import { useStore } from '@/lib/store';
import { useTerms } from '@/lib/terms';
import type { Student } from '@/lib/types';

type Draft = {
  name: string;
  classId: string;
  batchId: string;
  rollNumber: string;
  parentName: string;
  parentPhone: string;
  parentEmail: string;
  status: Student['status'];
  joinedOn: string;
  notes: string;
  whatsappOptIn: boolean;
};

export function StudentForm({
  open,
  onClose,
  student,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  student?: Student | null;
  onSaved?: (s: Student) => void;
}) {
  const { classes, batches, saveStudent } = useStore();
  const terms = useTerms();
  const toast = useToast();
  const [d, setD] = useState<Draft>(blank());
  const [errors, setErrors] = useState<Partial<Record<keyof Draft, string>>>({});

  function blank(): Draft {
    const firstClass = classes[0]?.id ?? '';
    return {
      name: '',
      classId: firstClass,
      batchId: batches.find((b) => b.classId === firstClass)?.id ?? '',
      rollNumber: '',
      parentName: '',
      parentPhone: '',
      parentEmail: '',
      status: 'active',
      joinedOn: todayISO(),
      notes: '',
      whatsappOptIn: false,
    };
  }

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setD(
      student
        ? {
            name: student.name,
            classId: student.classId,
            batchId: student.batchId,
            rollNumber: student.rollNumber,
            parentName: student.parentName,
            parentPhone: student.parentPhone,
            parentEmail: student.parentEmail,
            status: student.status,
            joinedOn: student.joinedOn,
            notes: student.notes ?? '',
            whatsappOptIn: !!student.whatsappOptIn,
          }
        : blank(),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, student]);

  const classBatches = batches.filter((b) => b.classId === d.classId);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((p) => ({ ...p, [k]: v }));

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: typeof errors = {};
    if (!d.name.trim()) errs.name = 'Enter the student’s name.';
    if (!d.classId) errs.classId = `Add a ${terms.level} first.`;
    if (!d.batchId) errs.batchId = 'Pick a batch.';
    if (d.parentPhone && d.parentPhone.replace(/\D/g, '').length < 10) errs.parentPhone = 'Enter a 10-digit number.';
    if (d.parentEmail && !/^\S+@\S+\.\S+$/.test(d.parentEmail)) errs.parentEmail = 'Enter a valid email.';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    const saved = saveStudent({ ...d, id: student?.id });
    toast(student ? `${saved.name} updated` : `${saved.name} added as ${saved.code}`);
    onSaved?.(saved);
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={student ? 'Edit student' : 'Add student'}
      description={student ? `${student.code}` : 'A student ID and roll number are assigned automatically.'}
      size="lg"
      footer={
        <>
          <button type="button" className="btn-ghost btn-sm" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="student-form" className="btn-primary btn-sm">
            {student ? 'Save changes' : 'Add student'}
          </button>
        </>
      }
    >
      {batches.length === 0 && (
        <div className="mb-4 rounded-2xl bg-cream-soft p-3.5 text-[13px] text-ink-soft">
          Students join a batch.{' '}
          <Link href="/batches" onClick={onClose} className="font-semibold text-ink underline">
            Add a class and batch first
          </Link>
          .
        </div>
      )}
      <form id="student-form" onSubmit={submit} className="grid grid-cols-1 gap-4 sm:grid-cols-2" noValidate>
        <Field label="Full name" error={errors.name} className="sm:col-span-2">
          <input
            autoFocus
            className={`input ${errors.name ? 'input-error' : ''}`}
            value={d.name}
            onChange={(e) => set('name', e.target.value)}
            placeholder="e.g. Kavya Raman"
          />
        </Field>
        <Field label={terms.Level} error={errors.classId}>
          <select
            className="select"
            value={d.classId}
            onChange={(e) => {
              const classId = e.target.value;
              setD((p) => ({ ...p, classId, batchId: batches.find((b) => b.classId === classId)?.id ?? '' }));
            }}
          >
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Batch" error={errors.batchId}>
          <select className="select" value={d.batchId} onChange={(e) => set('batchId', e.target.value)}>
            {classBatches.length === 0 && <option value="">No batches in this {terms.level}</option>}
            {classBatches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Parent / guardian name">
          <input className="input" value={d.parentName} onChange={(e) => set('parentName', e.target.value)} />
        </Field>
        <Field label="Parent phone (WhatsApp)" error={errors.parentPhone}>
          <input
            className={`input ${errors.parentPhone ? 'input-error' : ''}`}
            inputMode="tel"
            value={d.parentPhone}
            onChange={(e) => set('parentPhone', e.target.value)}
            placeholder="+91 98xxx xxxxx"
          />
        </Field>
        <Field label="Parent email" error={errors.parentEmail}>
          <input
            className={`input ${errors.parentEmail ? 'input-error' : ''}`}
            type="email"
            value={d.parentEmail}
            onChange={(e) => set('parentEmail', e.target.value)}
          />
        </Field>
        <label className="flex items-start gap-3 rounded-2xl border border-ink/10 p-3.5 sm:col-span-2">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 accent-[#1C1917]"
            checked={d.whatsappOptIn}
            onChange={(e) => set('whatsappOptIn', e.target.checked)}
          />
          <span className="text-sm">
            <span className="flex items-center gap-1.5 font-semibold text-ink">
              <WhatsAppLogo className="h-4 w-4" />
              Parent agreed to WhatsApp updates
            </span>
            <span className="block text-[13px] text-ink-muted">Needed before the app can send invoices and reminders to this number automatically.</span>
          </span>
        </label>
        <Field label="Joined on">
          <input className="input" type="date" value={d.joinedOn} onChange={(e) => set('joinedOn', e.target.value)} />
        </Field>
        {student && (
          <>
            <Field label="Roll number">
              <input className="input" value={d.rollNumber} onChange={(e) => set('rollNumber', e.target.value)} />
            </Field>
            <Field label="Status">
              <select className="select" value={d.status} onChange={(e) => set('status', e.target.value as Student['status'])}>
                <option value="active">Active</option>
                <option value="inactive">Inactive (left or on break)</option>
              </select>
            </Field>
          </>
        )}
        <Field label="Notes" className="sm:col-span-2" hint="Only visible to your staff.">
          <textarea className="input min-h-[72px]" value={d.notes} onChange={(e) => set('notes', e.target.value)} />
        </Field>
      </form>
    </Modal>
  );
}
