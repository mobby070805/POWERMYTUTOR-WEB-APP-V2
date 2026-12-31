'use client';

import { CheckCircle2, FlaskConical, Mail, MessageCircle, Send } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { CardHeader, PageHeader } from '@/components/ui/primitives';
import { ConfirmDialog } from '@/components/ui/Modal';
import { appApi } from '@/lib/appApi';
import { formatMoney } from '@/lib/region';
import { ago } from '@/components/views/NoticesView';

interface Plan {
  live: boolean;
  families: { studentId: string; student: string; text: string }[];
  skipped: { recentlyReminded: number; noContact: number };
  noWhatsappConsent: number;
  totals: { families: number; whatsapp: number; email: number; amount: number };
  history: { at: string; status: string; messages: number; families: number }[];
}
interface Result { live: boolean; families: number; sent: number; test: number; failed: number; errors: string[] }

/** The phone app's "Remind all unpaid": one click sends every unpaid family a WhatsApp + email reminder (once every 3 days at most). */
export function FeeRemindersView() {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [error, setError] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => appApi<Plan>('/api/app/owner/reminders?center=all').then(setPlan).catch((e) => setError((e as Error).message)), []);
  useEffect(() => {
    load();
  }, [load]);
  async function send() {
    setOpen(false);
    setBusy(true);
    setError('');
    try {
      setResult(await appApi<Result>('/api/app/owner/reminders', { body: { center: 'all' } }));
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      <PageHeader title="Remind all unpaid"/>
      {plan && !plan.live && (
        <div className="mb-4 flex items-start gap-2 rounded-2xl border border-brand/30 bg-brand/5 p-3 text-[13px]">
          <FlaskConical className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
          Test mode: messages are recorded, not really sent. They go out for real once WhatsApp and email are set up.
        </div>
      )}
      {error && <div className="card card-pad mb-4 text-sm text-danger">{error}</div>}
      {!plan ? (
        !error && <div className="card card-pad text-sm text-ink-muted">Loading…</div>
      ) : result ? (
        <div className="card card-pad text-center">
          <CheckCircle2 className="mx-auto h-10 w-10 text-green" />
          <h2 className="mt-2 font-display text-xl font-bold">{result.live ? 'Reminders sent' : 'Reminders recorded (test)'}</h2>
          <p className="text-sm text-ink-muted">
            {result.families} famil{result.families === 1 ? 'y' : 'ies'} · {result.live ? `${result.sent} messages sent` : `${result.test} messages recorded`}{result.failed ? ` · ${result.failed} failed` : ''}
          </p>
          {result.errors.length > 0 && <p className="mt-1 text-[12px] text-ink-muted">{result.errors.join(' · ')}</p>}
          <button className="btn-ghost btn-sm mt-4" onClick={() => setResult(null)}>Done</button>
        </div>
      ) : plan.totals.families === 0 ? (
        <div className="card card-pad text-center">
          <CheckCircle2 className={`mx-auto h-9 w-9 ${plan.skipped.recentlyReminded || plan.skipped.noContact ? 'text-ink-muted' : 'text-green'}`} />
          <h2 className="mt-2 font-display text-lg font-bold">
            {plan.skipped.recentlyReminded ? 'Everyone was reminded recently' : plan.skipped.noContact ? 'No one to remind' : 'No unpaid fees'}
          </h2>
          <p className="text-sm text-ink-muted">
            {plan.skipped.recentlyReminded
              ? `${plan.skipped.recentlyReminded} famil${plan.skipped.recentlyReminded === 1 ? 'y was' : 'ies were'} reminded in the last 3 days. Each family is reminded at most once every 3 days.`
              : plan.skipped.noContact
                ? ''
                : 'All fees are paid'}
          </p>
          {plan.skipped.noContact > 0 && (
            <p className="mt-1 text-sm text-ink-muted">
              {plan.skipped.noContact} famil{plan.skipped.noContact === 1 ? 'y owes fees but has' : 'ies owe fees but have'} no email and no WhatsApp consent. Add a parent email on the student.
            </p>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <section className="card card-pad">
            <div className="font-display text-2xl font-bold">{plan.totals.families} famil{plan.totals.families === 1 ? 'y' : 'ies'} to remind</div>
            <p className="text-sm text-ink-muted">{formatMoney(plan.totals.amount)} unpaid in total</p>
            <div className="mt-3 flex gap-4 text-sm">
              <span className="inline-flex items-center gap-1.5"><MessageCircle className="h-4 w-4 text-green" />WhatsApp {plan.totals.whatsapp}</span>
              <span className="inline-flex items-center gap-1.5"><Mail className="h-4 w-4 text-ink-soft" />Email {plan.totals.email}</span>
            </div>
            <ul className="mt-3 space-y-1 text-[13px] text-ink-muted">
              {plan.skipped.recentlyReminded > 0 && <li>{plan.skipped.recentlyReminded} skipped: already reminded in the last 3 days.</li>}
              {plan.noWhatsappConsent > 0 && <li>{plan.noWhatsappConsent} parents haven’t agreed to WhatsApp, so they get email only.</li>}
              {plan.skipped.noContact > 0 && <li>{plan.skipped.noContact} skipped: no WhatsApp consent and no email.</li>}
            </ul>
            <button className="btn-primary btn-sm mt-4" onClick={() => setOpen(true)} disabled={busy}>
              <Send className="h-4 w-4" strokeWidth={1.8} />
              Send to {plan.totals.families} famil{plan.totals.families === 1 ? 'y' : 'ies'}
            </button>
          </section>
          <section className="card card-pad">
            <CardHeader title="What parents receive" />
            <p className="mt-3 whitespace-pre-line rounded-2xl bg-cream-soft p-3 text-sm leading-relaxed">{plan.families[0]?.text}</p>
          </section>
        </div>
      )}
      {plan && plan.history.length > 0 && (
        <section className="card card-pad mt-4">
          <CardHeader title="Recent reminders" />
          <ul className="mt-2 divide-y divide-ink/[0.06] text-[13px]">
            {plan.history.map((h, i) => (
              <li key={i} className="flex justify-between py-2">
                <span>{ago(h.at)} · {h.families} famil{h.families === 1 ? 'y' : 'ies'} · {h.messages} messages</span>
                <span className="text-ink-muted">{h.status}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        onConfirm={send}
        title="Send fee reminders?"
        message={`Send a reminder to ${plan?.totals.families ?? 0} families by WhatsApp and email?`}
        confirmLabel="Send"
        destructive={false}
      />
    </div>
  );
}
