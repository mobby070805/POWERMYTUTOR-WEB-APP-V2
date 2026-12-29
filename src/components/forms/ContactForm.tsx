'use client';

import { useEffect, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { Field } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';
import { CHANNEL_LABEL } from '@/lib/insights';
import { useStore } from '@/lib/store';
import type { ContactChannel, Student } from '@/lib/types';

const STAFF_CHANNELS: ContactChannel[] = ['call', 'meeting', 'whatsapp', 'email'];

/** Log a conversation with a parent that happened outside the app — a phone call or a meeting at the center. */
export function ContactForm({ student, onClose }: { student: Student | null; onClose: () => void }) {
  const { logContact } = useStore();
  const toast = useToast();
  const [channel, setChannel] = useState<ContactChannel>('call');
  const [note, setNote] = useState('');
  useEffect(() => {
    if (student) {
      setChannel('call');
      setNote('');
    }
  }, [student]);

  return (
    <Modal
      open={!!student}
      onClose={onClose}
      title="Log parent contact"
      description={student ? `${student.parentName || 'Parent'} of ${student.name}` : undefined}
      size="sm"
      footer={
        <>
          <button className="btn-ghost btn-sm" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary btn-sm" type="submit" form="contact-form">
            Save
          </button>
        </>
      }
    >
      <form
        id="contact-form"
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!student) return;
          logContact(student.id, channel, note);
          toast(`${CHANNEL_LABEL[channel]} with ${student.parentName || 'parent'} logged`);
          onClose();
        }}
      >
        <div>
          <span className="label">How</span>
          <div className="flex flex-wrap gap-1.5">
            {STAFF_CHANNELS.map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={channel === c}
                onClick={() => setChannel(c)}
                className={`pill border px-3 py-1 text-[13px] ${channel === c ? 'border-brand bg-brand text-white' : 'border-ink/15 text-ink-soft hover:border-ink/30'}`}
              >
                {CHANNEL_LABEL[c]}
              </button>
            ))}
          </div>
        </div>
        <Field label="What was discussed (optional)">
          <textarea
            autoFocus
            className="input min-h-[80px]"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="e.g. Agreed on 2 extra practice sessions a week"
          />
        </Field>
      </form>
    </Modal>
  );
}
