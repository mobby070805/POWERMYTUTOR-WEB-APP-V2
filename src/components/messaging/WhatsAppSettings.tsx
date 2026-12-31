'use client';

import { Check, Plus } from 'lucide-react';
import Link from 'next/link';
import { InfoTip } from '@/components/ui/InfoTip';
import { CardHeader } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';
import { WhatsAppLogo } from '@/components/ui/WhatsAppLogo';
import { shiftMonth } from '@/lib/billing';
import { PRICE_PAISE, formatPaise, messagingOf } from '@/lib/messaging';
import { formatDate, plural, todayISO } from '@/lib/format';
import { useStore } from '@/lib/store';
import { useWhatsAppStatus } from '@/lib/whatsapp/client';
import { localDay } from '@/lib/region';

const DEV = process.env.NODE_ENV !== 'production';

/** Settings → WhatsApp messaging: connection, prepaid balance, automation and parent consent. */
export function WhatsAppSettings() {
  const toast = useToast();
  const status = useWhatsAppStatus();
  const { center, students, invoices, messages, saveMessaging, addMessageBalance, setWhatsappOptIn } = useStore();
  const m = messagingOf(center);
  const today = todayISO();
  const thisMonth = today.slice(0, 7);

  const active = students.filter((s) => s.status === 'active');
  const agreed = active.filter((s) => s.whatsappOptIn).length;
  const withPhone = active.filter((s) => s.parentPhone).length;
  const monthMsgs = messages.filter((x) => x.at.slice(0, 7) === thisMonth);
  const sent = monthMsgs.filter((x) => x.status !== 'failed');
  const spent = sent.reduce((a, x) => a + x.costPaise, 0);
  // Estimate from last month's invoices: one invoice message each, reminders on top for the unpaid share.
  const lastMonthInvoices = invoices.filter((i) => i.month === shiftMonth(thisMonth, -1) && i.status !== 'void').length;
  const perMonth = (lastMonthInvoices || active.length) * PRICE_PAISE;
  const months = perMonth ? Math.floor(m.balancePaise / perMonth) : 0;

  return (
    <section id="whatsapp" className="card card-pad scroll-mt-24">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-ink/10 bg-white">
            <WhatsAppLogo className="h-7 w-7" />
          </span>
          <div className="min-w-0">
            <h2 className="h2">WhatsApp messaging</h2>
            <p className="mt-0.5 text-[13px] text-ink-muted">Invoices and reminders sent by the app from a verified business number. Charged per message.</p>
          </div>
        </div>
        {status &&
          (status.canSend ? (
            <span className="pill-green shrink-0">
              <Check className="h-3 w-3" strokeWidth={2.4} />
              Connected
            </span>
          ) : (
            <span className="pill-outline shrink-0">Not connected</span>
          ))}
      </div>

      {status && !status.canSend && (
        <p className="mt-4 rounded-2xl bg-cream-soft p-3.5 text-[13px] text-ink-soft">
          {status.reason} Your settings below are saved and take effect as soon as sending is on. Meanwhile the WhatsApp buttons send from your own phone,
          free.
        </p>
      )}

      <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-3">
        <div className="rounded-2xl border border-ink/10 bg-white p-4 md:col-span-1">
          <div className="text-[12px] text-ink-muted">Message balance</div>
          <div className="num mt-1 font-display text-2xl font-bold">{formatPaise(m.balancePaise)}</div>
          <div className="mt-0.5 text-[12px] text-ink-muted">
            {PRICE_PAISE > 0 ? `≈ ${plural(Math.floor(m.balancePaise / PRICE_PAISE), 'message')}` : 'Messages are free'}
            {months > 0 ? ` · about ${plural(months, 'month')}` : ''}
          </div>
          {DEV ? (
            <button
              className="btn-primary btn-sm mt-3"
              onClick={() => {
                addMessageBalance(10000);
                toast('₹100 test credit added (development only)', 'info');
              }}
            >
              <Plus className="h-4 w-4" strokeWidth={2} />
              Add ₹100 test credit
            </button>
          ) : (
            <button className="btn-ghost btn-sm mt-3" disabled>
              Top-up arrives with online payments
            </button>
          )}
        </div>

        <div className="rounded-2xl border border-ink/10 p-4">
          <div className="flex items-center gap-1 text-[12px] text-ink-muted">
            Price per message
            <InfoTip label="What you’re charged">
              One WhatsApp message to one parent. You’re charged only when WhatsApp accepts the message; failed sends cost nothing. Replies from parents within
              24 hours are free.
            </InfoTip>
          </div>
          <div className="num mt-1 font-display text-2xl font-bold">{formatPaise(PRICE_PAISE)}</div>
          <div className="mt-0.5 text-[12px] text-ink-muted">
            ≈ {formatPaise(perMonth)} a month for {plural(lastMonthInvoices || active.length, 'invoice')}
          </div>
        </div>

        <div className="rounded-2xl border border-ink/10 p-4">
          <div className="text-[12px] text-ink-muted">This month</div>
          <div className="num mt-1 font-display text-2xl font-bold">{sent.length}</div>
          <div className="mt-0.5 text-[12px] text-ink-muted">
            sent · {formatPaise(spent)} spent
            {monthMsgs.length - sent.length > 0 ? ` · ${monthMsgs.length - sent.length} failed` : ''}
          </div>
        </div>
      </div>

      <div className="mt-5 space-y-3">
        <label className="flex items-start gap-3 rounded-2xl border border-ink/10 p-3.5">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 accent-brand"
            checked={m.autoSendInvoices}
            onChange={(e) => {
              saveMessaging({ autoSendInvoices: e.target.checked });
              toast(e.target.checked ? 'Invoices will go out on WhatsApp automatically' : 'Automatic sending turned off', 'info');
            }}
          />
          <span className="text-sm">
            <span className="font-semibold text-ink">Send invoices on WhatsApp automatically every month</span>
            <span className="block text-[13px] text-ink-muted">
              On billing day {center.billing.day}, each new invoice goes to parents who agreed to WhatsApp updates. Runs on our server at 9 AM, even with the
              app closed.
            </span>
          </span>
        </label>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-ink/10 p-3.5">
          <span className="text-sm">
            <span className="font-semibold text-ink">Remind unpaid parents</span>
            <span className="block text-[13px] text-ink-muted">One reminder after the due date, repeated weekly until paid.</span>
          </span>
          <select
            className="select w-auto rounded-full py-1.5 text-[13px]"
            value={m.reminderAfterDays}
            onChange={(e) => saveMessaging({ reminderAfterDays: Number(e.target.value) })}
            aria-label="Reminder timing"
          >
            <option value={0}>Off</option>
            {[1, 3, 5, 7].map((d) => (
              <option key={d} value={d}>
                {d} {d === 1 ? 'day' : 'days'} after due
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-ink/10 p-3.5">
          <span className="text-sm">
            <span className="flex items-center gap-1 font-semibold text-ink">
              Parents who agreed to WhatsApp updates
              <InfoTip label="Why consent matters">
                WhatsApp only allows businesses to message people who have agreed to it. Collect it on your admission form (“I agree to receive fee and
                progress updates on WhatsApp”) and tick it on the student. Messaging people who didn’t agree gets numbers blocked and can get your sending
                number restricted.
              </InfoTip>
            </span>
            <span className="num block text-[13px] text-ink-muted">
              {agreed} of {active.length} active students · {withPhone - Math.min(withPhone, agreed)} with a phone still to confirm
            </span>
          </span>
          {agreed < active.length && (
            <button
              className="btn-ghost btn-sm"
              onClick={() => {
                const pending = active.filter((s) => !s.whatsappOptIn && s.parentPhone);
                if (
                  pending.length &&
                  window.confirm(
                    `Mark ${pending.length} parents as agreed? Only do this if they have all agreed to receive messages on WhatsApp, for example on your admission form.`,
                  )
                ) {
                  setWhatsappOptIn(
                    pending.map((s) => s.id),
                    true,
                  );
                  toast(`${plural(pending.length, 'parent')} marked as agreed`);
                }
              }}
            >
              Mark all as agreed
            </button>
          )}
        </div>
      </div>

      {messages.length > 0 && (
        <div className="mt-5">
          <div className="mb-1.5 text-[12px] font-medium text-ink-muted">Recent messages</div>
          <ul className="divide-y divide-ink/[0.06] rounded-2xl border border-ink/10">
            {messages.slice(0, 5).map((x) => {
              const s = students.find((st) => st.id === x.studentId);
              return (
                <li key={x.id} className="flex items-center justify-between gap-3 px-3 py-2 text-[13px]">
                  <span className="min-w-0 truncate">
                    <span className="font-medium text-ink">{s?.name ?? 'Student'}</span>
                    <span className="text-ink-muted"> · {x.kind === 'invoice' ? 'Invoice' : 'Reminder'} · {formatDate(localDay(x.at), { year: false })}</span>
                  </span>
                  <span className={`shrink-0 text-[12px] font-medium ${x.status === 'failed' ? 'text-danger' : 'text-green'}`} title={x.error}>
                    {x.status === 'failed' ? 'Failed' : `Sent · ${formatPaise(x.costPaise)}`}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <p className="mt-4 text-[12px] text-ink-muted">
        Send this month’s invoices now from{' '}
        <Link href="/fees" className="font-semibold text-ink underline">
          Fees
        </Link>
        .
      </p>
    </section>
  );
}
