'use client';

import { ChevronLeft, ChevronRight, Download, FileText, Mail, MoreHorizontal, Receipt, Search, Settings2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { InfoTip } from '@/components/ui/InfoTip';
import { Modal } from '@/components/ui/Modal';
import { EmptyState, Field, PageHeader, Segmented, StatCard } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';
import { billingDate, draftInvoices, invoiceMessage, invoiceState, monthLabel, shiftMonth, type InvoiceState } from '@/lib/billing';
import { csvEscape, downloadFile, formatDate, formatRupees, formatShortDate, plural, slugify, todayISO, whatsappNumber } from '@/lib/format';
import { useStore } from '@/lib/store';
import { useTerms } from '@/lib/terms';
import type { Invoice, PaymentMethod } from '@/lib/types';
import { SendWhatsAppModal } from '@/components/messaging/SendWhatsAppModal';
import { WhatsAppLogo } from '@/components/ui/WhatsAppLogo';
import { localDay } from '@/lib/region';
import { useIsSchool } from '@/lib/appApi';

type Filter = 'all' | 'unpaid' | 'overdue' | 'paid';

const STATE_PILL: Record<InvoiceState, { label: string; cls: string }> = {
  paid: { label: 'Paid', cls: 'pill-green' },
  due: { label: 'Due', cls: 'pill-outline' },
  overdue: { label: 'Overdue', cls: 'pill-danger' },
  void: { label: 'Cancelled', cls: 'pill-muted' },
};

export function FeesView() {
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();
  const terms = useTerms();
  const isSchool = useIsSchool();
  const { center, invoices, students, batches, studentById, batchById, classNames, createInvoices, markInvoiceSent, markInvoiceUnpaid, voidInvoice, logContact } =
    useStore();
  const today = todayISO();
  const month = /^\d{4}-\d{2}$/.test(params.get('month') ?? '') ? params.get('month')! : today.slice(0, 7);
  const [filter, setFilter] = useState<Filter>('all');
  const [q, setQ] = useState('');
  const [paying, setPaying] = useState<Invoice | null>(null);
  const [manage, setManage] = useState<Invoice | null>(null);
  const [waOpen, setWaOpen] = useState(false);

  const monthInvoices = invoices.filter((i) => i.month === month);
  const pending = useMemo(() => draftInvoices(center, students, batches, invoices, month), [center, students, batches, invoices, month]);
  const raiseOn = billingDate(month, center.billing);
  const live = monthInvoices.filter((i) => i.status !== 'void');
  const billed = live.reduce((a, i) => a + i.total, 0);
  const collected = live.filter((i) => i.status === 'paid').reduce((a, i) => a + i.total, 0);
  const unpaid = live.filter((i) => i.status === 'due');
  const overdue = unpaid.filter((i) => invoiceState(i, today) === 'overdue');
  // Overdue from earlier months still needs chasing, so it's always shown.
  const olderOverdue = invoices.filter((i) => i.month < month && invoiceState(i, today) === 'overdue');
  const feeBatches = batches.filter((b) => b.fee > 0).length;

  const rows = monthInvoices.filter((i) => {
    const st = invoiceState(i, today);
    if (filter === 'paid' && st !== 'paid') return false;
    if (filter === 'unpaid' && st !== 'due' && st !== 'overdue') return false;
    if (filter === 'overdue' && st !== 'overdue') return false;
    const term = q.trim().toLowerCase();
    if (!term) return true;
    const s = studentById.get(i.studentId);
    return [s?.name, s?.parentName, s?.code, i.number].some((x) => x?.toLowerCase().includes(term));
  });

  const go = (m: string) => router.replace(`/fees?month=${m}`, { scroll: false });

  function create() {
    const n = createInvoices(month);
    toast(n ? `${plural(n, 'invoice')} created for ${monthLabel(month)}` : 'Everyone already has an invoice', n ? 'success' : 'info');
  }

  function send(inv: Invoice, via: 'whatsapp' | 'email') {
    const s = studentById.get(inv.studentId);
    if (!s) return;
    markInvoiceSent(inv.id, via);
    logContact(s.id, via, `Invoice ${inv.number}`);
  }

  function exportCsv() {
    const header = ['Invoice', 'Month', 'Student ID', 'Student', terms.Level, 'Batch', 'Parent', 'Phone', 'Amount', 'Issued', 'Due', 'Status', 'Paid on', 'Method', 'Reference'];
    const lines = monthInvoices.map((i) => {
      const s = studentById.get(i.studentId);
      return [
        i.number, monthLabel(i.month), s?.code, s?.name, classNames.get(s?.classId ?? ''), batchById.get(s?.batchId ?? '')?.name, s?.parentName, s?.parentPhone,
        i.total, i.issuedOn, i.dueOn, invoiceState(i, today), i.paidOn ?? '', i.method ?? '', i.reference ?? '',
      ]
        .map(csvEscape)
        .join(',');
    });
    downloadFile(`${slugify(center.name)}-fees-${month}.csv`, [header.join(','), ...lines].join('\n'));
  }

  return (
    <div>
      {isSchool && (
        <p className="mb-4 rounded-2xl bg-cream-soft p-3.5 text-[13px] text-ink-soft">
          Term fees are in{' '}
          <Link href="/school-fees" className="font-semibold text-brand underline">
            School fees
          </Link>
          . This page is for monthly fees only.
        </p>
      )}
      <PageHeader
        title="Fees"
        description={
          <span className="inline-flex flex-wrap items-center gap-x-1.5">
            Invoices go out on day {center.billing.day} of every month
            {center.billing.autoCreate ? ', automatically' : ''}
            <InfoTip label="How fees work">
              Each student is billed their batch’s monthly fee (set it in {terms.Levels} & batches). On the billing day the month’s invoices are created;
              send each one by WhatsApp or email with one tap, then mark it paid when the money comes in. Parents also see their invoices in the parent
              portal.
            </InfoTip>
          </span>
        }
        actions={
          <>
            <button className="btn-ghost btn-sm" onClick={() => setWaOpen(true)} disabled={!monthInvoices.length && !olderOverdue.length}>
              <WhatsAppLogo className="h-[18px] w-[18px]" />
              Send on WhatsApp
            </button>
            <Link href="/settings#fees" className="btn-ghost btn-sm">
              <Settings2 className="h-4 w-4" strokeWidth={1.8} />
              Fee settings
            </Link>
            <button className="btn-ghost btn-sm hidden sm:inline-flex" onClick={exportCsv} disabled={!monthInvoices.length}>
              <Download className="h-4 w-4" strokeWidth={1.8} />
              CSV
            </button>
          </>
        }
      />

      <div className="mb-4 flex items-center gap-1">
        <button className="icon-btn" onClick={() => go(shiftMonth(month, -1))} aria-label="Previous month">
          <ChevronLeft className="h-5 w-5" strokeWidth={1.8} />
        </button>
        <span className="min-w-[150px] text-center font-display text-lg font-bold tracking-tight">{monthLabel(month)}</span>
        <button className="icon-btn" onClick={() => go(shiftMonth(month, 1))} disabled={month >= shiftMonth(today.slice(0, 7), 1)} aria-label="Next month">
          <ChevronRight className="h-5 w-5" strokeWidth={1.8} />
        </button>
        {month !== today.slice(0, 7) && (
          <button className="btn-ghost btn-sm ml-1" onClick={() => go(today.slice(0, 7))}>
            This month
          </button>
        )}
      </div>

      {feeBatches === 0 ? (
        <div className="card">
          <EmptyState
            icon={Receipt}
            title="Set a monthly fee on your batches"
            description="Invoices are made from each batch’s monthly fee. Open a batch, enter its fee, and this page fills in."
            action={<Link href="/batches" className="btn-primary btn-sm">{terms.Levels} & batches</Link>}
          />
        </div>
      ) : (
        <>
          {pending.length > 0 && (
            <section className="mb-4 flex flex-col gap-3 rounded-2xl border border-brand/15 bg-brand/[0.06] p-5 text-ink sm:flex-row sm:items-center sm:justify-between sm:rounded-3xl">
              <div className="min-w-0">
                <h2 className="font-display text-lg font-bold tracking-tight">
                  {monthInvoices.length ? `${plural(pending.length, 'student')} not invoiced yet` : `${monthLabel(month)} invoices`}
                </h2>
                <p className="mt-0.5 text-[13px] text-ink-muted">
                  {plural(pending.length, 'invoice')} · {formatRupees(pending.reduce((a, i) => a + i.total, 0))}
                  {raiseOn > today && center.billing.autoCreate ? ` · created automatically on ${formatDate(raiseOn, { year: false })}` : ''}
                </p>
              </div>
              <button className="btn-primary btn-sm shrink-0" onClick={create}>
                {raiseOn > today ? 'Create now' : 'Create invoices'}
              </button>
            </section>
          )}

          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <StatCard label="Billed" value={formatRupees(billed)} sub={plural(live.length, 'invoice')} />
            <StatCard label="Collected" value={formatRupees(collected)} sub={billed ? `${Math.round((collected / billed) * 100)}% of billed` : '—'} />
            <StatCard label="Outstanding" value={formatRupees(billed - collected)} sub={plural(unpaid.length, 'unpaid invoice')} />
            <StatCard
              label="Overdue"
              value={<span className={overdue.length ? 'text-danger' : ''}>{overdue.length}</span>}
              sub={overdue.length ? formatRupees(overdue.reduce((a, i) => a + i.total, 0)) : 'Nothing overdue'}
            />
          </div>

          {olderOverdue.length > 0 && (
            <p className="mt-3 rounded-2xl border border-danger/20 bg-danger-tint/50 px-4 py-2.5 text-[13px] text-ink-soft">
              <span className="font-semibold text-danger">{plural(olderOverdue.length, 'invoice')} from earlier months still unpaid</span> ·{' '}
              {formatRupees(olderOverdue.reduce((a, i) => a + i.total, 0))} ·{' '}
              <button className="font-semibold text-ink underline" onClick={() => go(olderOverdue[0].month)}>
                See {monthLabel(olderOverdue[0].month)}
              </button>
            </p>
          )}

          <section className="card mt-4 overflow-hidden">
            <div className="flex flex-col gap-2 border-b border-ink/[0.07] p-3 sm:flex-row sm:items-center sm:justify-between sm:p-4">
              <Segmented
                id="fee-filter"
                size="sm"
                value={filter}
                onChange={setFilter}
                options={[
                  { value: 'all', label: `All ${monthInvoices.length}` },
                  { value: 'unpaid', label: `Unpaid ${unpaid.length}` },
                  { value: 'overdue', label: `Overdue ${overdue.length}` },
                  { value: 'paid', label: 'Paid' },
                ]}
              />
              <div className="relative sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" strokeWidth={1.8} />
                <input className="input rounded-full py-2 pl-9 text-[13px]" placeholder="Student, parent or invoice no." value={q} onChange={(e) => setQ(e.target.value)} />
              </div>
            </div>
            {rows.length === 0 ? (
              <p className="px-5 py-10 text-center text-sm text-ink-muted">
                {monthInvoices.length ? 'Nothing matches.' : `No invoices for ${monthLabel(month)} yet.`}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="table-base">
                  <thead>
                    <tr>
                      <th>Student</th>
                      <th className="hidden md:table-cell">Invoice</th>
                      <th className="text-right">Amount</th>
                      <th className="hidden sm:table-cell">Due</th>
                      <th>Status</th>
                      <th className="hidden lg:table-cell">Sent</th>
                      <th className="text-right">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((inv) => {
                      const s = studentById.get(inv.studentId);
                      const st = invoiceState(inv, today);
                      const open = st === 'due' || st === 'overdue';
                      const text = s ? invoiceMessage(inv, s, center, today) : '';
                      const wa = s?.parentPhone && center.billing.channels.includes('whatsapp') ? `https://wa.me/${whatsappNumber(s.parentPhone)}?text=${encodeURIComponent(text)}` : '';
                      const mail =
                        s?.parentEmail && center.billing.channels.includes('email')
                          ? `mailto:${s.parentEmail}?subject=${encodeURIComponent(`${center.name}: fee for ${monthLabel(inv.month)} (${inv.number})`)}&body=${encodeURIComponent(text)}`
                          : '';
                      return (
                        <tr key={inv.id} className={st === 'void' ? 'opacity-55' : ''}>
                          <td className="min-w-[160px]">
                            {s ? (
                              <Link href={`/students/${s.id}`} className="block font-medium text-ink hover:underline">
                                {s.name}
                              </Link>
                            ) : (
                              <span className="text-ink-muted">Removed student</span>
                            )}
                            <span className="block text-[12px] text-ink-muted">
                              {s ? `${classNames.get(s.classId)} · ${batchById.get(s.batchId)?.name ?? ''}` : ''}
                            </span>
                          </td>
                          <td className="num hidden whitespace-nowrap text-[13px] text-ink-soft md:table-cell">{inv.number}</td>
                          <td className="num text-right font-semibold">{formatRupees(inv.total)}</td>
                          <td className="hidden whitespace-nowrap text-[13px] text-ink-soft sm:table-cell">{formatShortDate(inv.dueOn)}</td>
                          <td className="whitespace-nowrap">
                            <span className={STATE_PILL[st].cls}>{STATE_PILL[st].label}</span>
                            {st === 'paid' && inv.paidOn && <span className="ml-1.5 hidden text-[12px] text-ink-muted xl:inline">{formatShortDate(inv.paidOn)}</span>}
                          </td>
                          <td className="hidden whitespace-nowrap text-[12px] text-ink-muted lg:table-cell">
                            {inv.sentAt ? `${formatShortDate(localDay(inv.sentAt))} · ${(inv.sentVia ?? []).map((v) => (v === 'whatsapp' ? 'WhatsApp' : 'Email')).join(', ')}` : 'Not sent'}
                          </td>
                          <td>
                            <div className="flex items-center justify-end gap-1">
                              {open && wa && (
                                <a
                                  href={wa}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="icon-btn h-8 w-8"
                                  onClick={() => send(inv, 'whatsapp')}
                                  title={st === 'overdue' ? 'Send a reminder from your own WhatsApp (free)' : 'Send from your own WhatsApp (free)'}
                                  aria-label={`Send ${inv.number} on WhatsApp`}
                                >
                                  <WhatsAppLogo className="h-[18px] w-[18px]" />
                                </a>
                              )}
                              {open && mail && (
                                <a href={mail} className="icon-btn h-8 w-8" onClick={() => send(inv, 'email')} title="Send by email" aria-label={`Email ${inv.number}`}>
                                  <Mail className="h-4 w-4" strokeWidth={1.8} />
                                </a>
                              )}
                              {open && (
                                <button className="btn-ghost btn-sm whitespace-nowrap" onClick={() => setPaying(inv)}>
                                  Mark paid
                                </button>
                              )}
                              <button className="icon-btn h-8 w-8" onClick={() => setManage(inv)} aria-label={`More for ${inv.number}`}>
                                <MoreHorizontal className="h-4 w-4" strokeWidth={1.8} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          <p className="mt-3 flex items-start gap-1.5 text-[12px] text-ink-faint">
            WhatsApp and email open with the message ready so you can check it before sending.
            <InfoTip label="Automatic sending" align="right">
              Fully automatic sending — every parent messaged on the billing day without you tapping anything — switches on once your account is
              online: WhatsApp through Meta’s official WhatsApp Business platform (with an approved invoice template), email through our mail service,
              each with a UPI payment link.
            </InfoTip>
          </p>
        </>
      )}
      <PaymentForm invoice={paying} onClose={() => setPaying(null)} />
      <Modal
        open={!!manage}
        onClose={() => setManage(null)}
        title={manage ? `Invoice ${manage.number}` : ''}
        description={manage ? `${studentById.get(manage.studentId)?.name ?? ''} · ${monthLabel(manage.month)} · ${formatRupees(manage.total)}` : undefined}
        size="sm"
      >
        {manage && (
          <div className="space-y-2">
            <a href={`/print/invoice/${manage.id}`} target="_blank" rel="noopener" className="btn-ghost btn-sm w-full justify-start" onClick={() => setManage(null)}>
              <FileText className="h-4 w-4" strokeWidth={1.8} />
              {invoiceState(manage, today) === 'paid' ? 'View / print receipt' : 'View / print invoice'}
            </a>
            {manage.status === 'paid' && (
              <button
                className="btn-ghost btn-sm w-full justify-start"
                onClick={() => {
                  markInvoiceUnpaid(manage.id);
                  toast('Marked as unpaid', 'info');
                  setManage(null);
                }}
              >
                Mark as unpaid
              </button>
            )}
            {manage.status === 'due' && (
              <button
                className="btn-ghost btn-sm w-full justify-start text-danger"
                onClick={() => {
                  voidInvoice(manage.id);
                  toast(`${manage.number} cancelled`, 'info');
                  setManage(null);
                }}
              >
                Cancel this invoice
              </button>
            )}
            {manage.status === 'due' && <p className="px-1 text-[12px] text-ink-muted">A cancelled invoice isn’t created again for this month.</p>}
          </div>
        )}
      </Modal>
      <SendWhatsAppModal open={waOpen} onClose={() => setWaOpen(false)} month={month} />
    </div>
  );
}

const METHODS: { value: PaymentMethod; label: string }[] = [
  { value: 'upi', label: 'UPI' },
  { value: 'cash', label: 'Cash' },
  { value: 'bank', label: 'Bank transfer' },
  { value: 'card', label: 'Card' },
  { value: 'other', label: 'Other' },
];

function PaymentForm({ invoice, onClose }: { invoice: Invoice | null; onClose: () => void }) {
  const { studentById, markInvoicePaid } = useStore();
  const toast = useToast();
  const [paidOn, setPaidOn] = useState(todayISO());
  const [method, setMethod] = useState<PaymentMethod>('upi');
  const [reference, setReference] = useState('');
  const [last, setLast] = useState<string | null>(null);
  // Reset when a different invoice opens.
  if (invoice && invoice.id !== last) {
    setLast(invoice.id);
    setPaidOn(todayISO());
    setMethod('upi');
    setReference('');
  }
  const s = invoice ? studentById.get(invoice.studentId) : undefined;

  return (
    <Modal
      open={!!invoice}
      onClose={onClose}
      title="Record payment"
      description={invoice ? `${s?.name ?? ''} · ${invoice.number} · ${formatRupees(invoice.total)}` : undefined}
      size="sm"
      footer={
        <>
          <button className="btn-ghost btn-sm" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary btn-sm" type="submit" form="pay-form">
            Mark paid
          </button>
        </>
      }
    >
      <form
        id="pay-form"
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!invoice) return;
          markInvoicePaid(invoice.id, { paidOn, method, reference: reference.trim() });
          toast(`${formatRupees(invoice.total)} received from ${s?.parentName || s?.name || 'parent'}`);
          onClose();
        }}
      >
        <div>
          <span className="label">Paid by</span>
          <div className="flex flex-wrap gap-1.5">
            {METHODS.map((m) => (
              <button
                key={m.value}
                type="button"
                aria-pressed={method === m.value}
                onClick={() => setMethod(m.value)}
                className={`pill border px-3 py-1 text-[13px] ${method === m.value ? 'border-brand bg-brand text-white' : 'border-ink/15 text-ink-soft hover:border-ink/30'}`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
        <Field label="Paid on">
          <input className="input" type="date" value={paidOn} max={todayISO()} onChange={(e) => setPaidOn(e.target.value)} />
        </Field>
        <Field label={method === 'upi' ? 'UPI reference (optional)' : 'Reference / receipt no. (optional)'}>
          <input className="input num" value={reference} onChange={(e) => setReference(e.target.value)} placeholder={method === 'upi' ? 'e.g. 428193650212' : ''} />
        </Field>
      </form>
    </Modal>
  );
}
