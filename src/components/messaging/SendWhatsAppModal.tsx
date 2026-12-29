'use client';

import { AlertTriangle, Check, Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { Segmented } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';
import { WhatsAppLogo } from '@/components/ui/WhatsAppLogo';
import { monthLabel } from '@/lib/billing';
import { PRICE_PAISE, TEMPLATES, formatPaise, messagingOf, planMessages } from '@/lib/messaging';
import { formatRupees, plural } from '@/lib/format';
import { useStore } from '@/lib/store';
import type { MessageKind } from '@/lib/types';
import { sendPlanned, useWhatsAppStatus } from '@/lib/whatsapp/client';

/**
 * Sends a month's invoices (or overdue reminders) through the WhatsApp Business API in one go.
 * Only parents who agreed to WhatsApp updates are messaged; each message is charged to the center's
 * prepaid balance.
 */
export function SendWhatsAppModal({ open, onClose, month }: { open: boolean; onClose: () => void; month: string }) {
  const toast = useToast();
  const status = useWhatsAppStatus();
  const { center, invoices, messages, studentById, recordMessages, setWhatsappOptIn } = useStore();
  const [kind, setKind] = useState<MessageKind>('invoice');
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{ sent: number; failed: { name: string; error: string }[] } | null>(null);

  useEffect(() => {
    if (open) setResult(null);
  }, [open, kind]);

  const plan = useMemo(
    () => planMessages(kind, invoices, studentById, center, messages, { month }),
    [kind, invoices, studentById, center, messages, month],
  );
  const settings = messagingOf(center);
  const cost = plan.ready.length * PRICE_PAISE;
  const affordable = PRICE_PAISE === 0 ? plan.ready.length : Math.max(0, Math.floor(settings.balancePaise / PRICE_PAISE));
  const short = cost > settings.balancePaise;
  const monthHasInvoices = invoices.some((i) => i.month === month && i.status !== 'void');
  const sendable = Math.min(affordable, plan.ready.length);

  async function send() {
    const batch = plan.ready.slice(0, affordable);
    if (!batch.length) return;
    setSending(true);
    const results = await sendPlanned(batch, TEMPLATES[kind]);
    const failed: { name: string; error: string }[] = [];
    recordMessages(
      batch.map((p) => {
        const r = results.get(p.invoice.id);
        const ok = !!r?.ok;
        if (!ok) failed.push({ name: p.student.name, error: r?.error ?? 'No response' });
        return {
          studentId: p.student.id,
          invoiceId: p.invoice.id,
          kind,
          to: p.to,
          status: ok ? ('sent' as const) : ('failed' as const),
          providerId: r?.id,
          error: ok ? undefined : r?.error,
          costPaise: ok ? PRICE_PAISE : 0,
        };
      }),
    );
    setSending(false);
    const sent = batch.length - failed.length;
    setResult({ sent, failed });
    if (sent) toast(`${plural(sent, 'message')} sent on WhatsApp · ${formatPaise(sent * PRICE_PAISE)}`);
    else toast('Nothing was sent — see the errors.', 'error');
  }

  const connected = status?.canSend;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Send on WhatsApp"
      description="From the verified business number, using Meta-approved templates. Parents get it even if they haven’t saved your number."
      size="lg"
      footer={
        result ? (
          <button className="btn-primary btn-sm" onClick={onClose}>
            Done
          </button>
        ) : (
          <>
            <button className="btn-ghost btn-sm" onClick={onClose}>
              Cancel
            </button>
            <button className="btn-primary btn-sm" onClick={send} disabled={!connected || sending || affordable === 0 || plan.ready.length === 0}>
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <WhatsAppLogo className="h-4 w-4" />}
              {sending ? 'Sending…' : sendable ? `Send ${plural(sendable, 'message')} · ${formatPaise(sendable * PRICE_PAISE)}` : 'Send'}
            </button>
          </>
        )
      }
    >
      <div className="space-y-4">
        <Segmented
          id="wa-kind"
          size="sm"
          value={kind}
          onChange={setKind}
          options={[
            { value: 'invoice', label: `${monthLabel(month)} invoices` },
            { value: 'reminder', label: 'Overdue reminders' },
          ]}
        />

        {status && !connected && (
          <div className="flex gap-3 rounded-2xl border border-ink/15 bg-cream-soft p-3.5 text-[13px] text-ink-soft">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-ink" strokeWidth={1.8} />
            <span>
              <span className="font-semibold text-ink">WhatsApp sending isn’t switched on yet.</span> {status.reason} Until then, use the WhatsApp button on
              each invoice to send from your own phone (free).{' '}
              <Link href="/settings#whatsapp" onClick={onClose} className="font-semibold text-ink underline">
                Messaging settings
              </Link>
            </span>
          </div>
        )}

        {result ? (
          <div className="space-y-3">
            <div className="flex items-center gap-3 rounded-2xl bg-green-tint p-4 text-green">
              <Check className="h-5 w-5" strokeWidth={2.4} />
              <span className="text-sm font-semibold">
                {plural(result.sent, 'message')} sent · {formatPaise(result.sent * PRICE_PAISE)} charged
              </span>
            </div>
            {result.failed.length > 0 && (
              <div className="rounded-2xl border border-danger/30 p-3.5">
                <div className="text-[13px] font-semibold text-danger">{plural(result.failed.length, 'message')} failed (not charged)</div>
                <ul className="mt-1 max-h-40 space-y-0.5 overflow-y-auto text-[12px] text-ink-muted">
                  {result.failed.map((f, i) => (
                    <li key={i}>
                      <span className="text-ink-soft">{f.name}</span> — {f.error}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        ) : (
          <>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                ['Ready to send', String(plan.ready.length)],
                ['Cost', formatPaise(cost)],
                ['Balance', formatPaise(settings.balancePaise)],
                [kind === 'invoice' ? 'Already sent' : 'Reminded this week', String(plan.done)],
              ].map(([k, v]) => (
                <div key={k} className="rounded-2xl border border-ink/10 p-3">
                  <dt className="text-[12px] text-ink-muted">{k}</dt>
                  <dd className={`num font-display text-lg font-bold ${k === 'Balance' && short ? 'text-danger' : ''}`}>{v}</dd>
                </div>
              ))}
            </dl>

            {short && plan.ready.length > 0 && (
              <p className="text-[13px] text-danger">
                Balance covers {plural(affordable, 'message')} of {plan.ready.length}.{' '}
                <Link href="/settings#whatsapp" onClick={onClose} className="font-semibold underline">
                  Add balance
                </Link>
              </p>
            )}

            {plan.ready.length > 0 && (
              <div>
                <div className="mb-1.5 text-[12px] font-medium text-ink-muted">Going to</div>
                <ul className="max-h-44 divide-y divide-ink/[0.06] overflow-y-auto rounded-2xl border border-ink/10">
                  {plan.ready.map((p) => (
                    <li key={p.invoice.id} className="flex items-center justify-between gap-3 px-3 py-2 text-[13px]">
                      <span className="min-w-0 truncate">
                        <span className="font-medium text-ink">{p.student.parentName || 'Parent'}</span>
                        <span className="text-ink-muted"> · {p.student.name}</span>
                      </span>
                      <span className="num shrink-0 text-ink-muted">{formatRupees(p.invoice.total)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {plan.ready.length === 0 && plan.noConsent.length === 0 && plan.noPhone.length === 0 && (
              <p className="rounded-2xl bg-cream-soft p-4 text-center text-[13px] text-ink-muted">
                {kind === 'reminder'
                  ? 'No overdue invoices need a reminder right now.'
                  : monthHasInvoices
                    ? 'Nothing to send — every unpaid invoice this month has already gone out on WhatsApp.'
                    : `No invoices for ${monthLabel(month)} yet. Create them on the Fees page first.`}
              </p>
            )}

            {(plan.noConsent.length > 0 || plan.noPhone.length > 0) && (
              <div className="space-y-2 rounded-2xl border border-ink/10 p-3.5 text-[13px]">
                {plan.noConsent.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-ink-soft">
                      <span className="font-semibold text-ink">{plural(plan.noConsent.length, 'parent')}</span> haven’t agreed to WhatsApp updates, so they’re
                      skipped.
                    </span>
                    <button
                      className="btn-ghost btn-sm"
                      onClick={() => {
                        if (
                          window.confirm(
                            `Only do this if these ${plan.noConsent.length} parents have agreed to receive messages on WhatsApp (for example on the admission form). Mark them as agreed?`,
                          )
                        ) {
                          setWhatsappOptIn(
                            plan.noConsent.map((s) => s.id),
                            true,
                          );
                          toast('Marked as agreed to WhatsApp updates');
                        }
                      }}
                    >
                      They’ve agreed
                    </button>
                  </div>
                )}
                {plan.noPhone.length > 0 && (
                  <p className="text-ink-soft">
                    <span className="font-semibold text-ink">{plural(plan.noPhone.length, 'student')}</span> have no parent phone number:{' '}
                    {plan.noPhone
                      .slice(0, 4)
                      .map((s) => s.name)
                      .join(', ')}
                    {plan.noPhone.length > 4 ? '…' : ''}
                  </p>
                )}
              </div>
            )}

            <p className="text-[12px] text-ink-muted">
              {formatPaise(PRICE_PAISE)} per message, charged only for messages WhatsApp accepts. Template: <span className="font-mono">{TEMPLATES[kind]}</span>
              {status?.sender ? ` · from ${status.sender}` : ''}.
            </p>
          </>
        )}
      </div>
    </Modal>
  );
}
