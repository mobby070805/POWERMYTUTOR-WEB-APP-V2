'use client';

import Link from 'next/link';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { CenterLogo } from '@/components/ui/CenterLogo';
import { invoiceState, monthLabel, upiLink, type InvoiceState } from '@/lib/billing';
import { formatDate, formatRupees } from '@/lib/format';
import { APP_NAME } from '@/lib/nav';
import { useStore } from '@/lib/store';
import { useTerms } from '@/lib/terms';
import { PrintFrame, sheet } from './PrintDocs';

const METHOD: Record<string, string> = { upi: 'UPI', cash: 'Cash', bank: 'Bank transfer', card: 'Card', other: 'Other' };

const STAMP: Record<InvoiceState, { label: string; cls: string }> = {
  paid: { label: 'Paid', cls: 'border-green text-green' },
  due: { label: 'Due', cls: 'border-ink text-ink' },
  overdue: { label: 'Overdue', cls: 'border-danger text-danger' },
  void: { label: 'Cancelled', cls: 'border-ink-faint text-ink-muted' },
};

/** A scannable UPI code with the amount and invoice number filled in, so parents can pay from the printout. */
function useQr(text: string) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    if (!text) return setSrc('');
    let alive = true;
    QRCode.toDataURL(text, { margin: 1, width: 360, errorCorrectionLevel: 'M', color: { dark: '#1C1917', light: '#FFFFFF' } })
      .then((url) => alive && setSrc(url))
      .catch(() => alive && setSrc(''));
    return () => {
      alive = false;
    };
  }, [text]);
  return src;
}

export function PrintInvoice({ id }: { id: string }) {
  const { invoices, studentById, classNames, batchById, center } = useStore();
  const terms = useTerms();
  const inv = invoices.find((i) => i.id === id);
  const s = inv ? studentById.get(inv.studentId) : undefined;
  const state = inv ? invoiceState(inv) : 'due';
  const upi = inv && (state === 'due' || state === 'overdue') ? upiLink(center, inv) : '';
  const qr = useQr(upi);

  if (!inv || !s) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-cream-soft text-sm text-ink-muted">
        Invoice not found in this center.
        <Link href="/fees" className="btn-ghost btn-sm">
          Go back
        </Link>
      </div>
    );
  }

  const stamp = STAMP[state];
  const isReceipt = state === 'paid';
  const paid = isReceipt ? inv.total : 0;
  const batch = batchById.get(s.batchId);
  const gstin = center.branding?.gstin;

  return (
    <PrintFrame title={`${isReceipt ? 'Receipt' : 'Invoice'} ${inv.number} · ${s.name}`} back={`/fees?month=${inv.month}`}>
      {!center.branding?.logo && (
        <p className="no-print mx-auto mb-3 max-w-[860px] rounded-2xl bg-white px-4 py-2.5 text-[13px] text-ink-soft shadow-soft">
          Add your center’s logo to every invoice in{' '}
          <Link href="/settings#branding" className="font-semibold text-ink underline">
            Settings → Branding
          </Link>
          .
        </p>
      )}
      <article className={`${sheet} relative overflow-hidden`}>
        {/* Header: who's billing */}
        <header className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between sm:gap-6 print:flex-row print:items-start print:justify-between">
          <div className="flex min-w-0 items-center gap-4">
            <CenterLogo center={center} size={64} />
            <div className="min-w-0">
              <div className="font-display text-[22px] font-extrabold leading-tight tracking-tight">{center.name}</div>
              <div className="mt-1 text-[12px] leading-relaxed text-ink-muted">
                {[center.address, center.city].filter(Boolean).join(', ')}
                {(center.phone || center.email) && <br />}
                {[center.phone, center.email].filter(Boolean).join(' · ')}
                {gstin && (
                  <>
                    <br />
                    GSTIN <span className="num font-medium text-ink-soft">{gstin}</span>
                  </>
                )}
              </div>
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-t border-ink/10 pt-4 sm:block sm:border-0 sm:pt-0 sm:text-right print:block print:border-0 print:pt-0 print:text-right">
            <div className="font-display text-[22px] font-extrabold uppercase leading-none tracking-[0.08em] sm:text-[26px]">{isReceipt ? 'Receipt' : 'Invoice'}</div>
            <div className="num text-[13px] text-ink-muted sm:mt-1.5">{inv.number}</div>
            <span className={`ml-auto inline-block rounded-full border-2 px-3 py-0.5 text-[11px] font-bold uppercase tracking-[0.14em] sm:ml-0 sm:mt-3 ${stamp.cls}`}>
              {stamp.label}
            </span>
          </div>
        </header>

        {/* Key facts */}
        <dl className="mt-7 grid grid-cols-2 overflow-hidden rounded-2xl bg-cream-soft sm:grid-cols-4 print:grid-cols-4">
          {[
            ['Invoice no.', inv.number, ''],
            ['Fee for', monthLabel(inv.month), ''],
            ['Issued on', formatDate(inv.issuedOn), ''],
            [isReceipt ? 'Paid on' : 'Due by', formatDate(isReceipt ? (inv.paidOn ?? inv.issuedOn) : inv.dueOn), state === 'overdue' ? 'text-danger' : ''],
          ].map(([k, v, cls]) => (
            <div key={k} className="px-4 py-3">
              <dt className="text-[11px] font-medium uppercase tracking-[0.12em] text-ink-muted">{k}</dt>
              <dd className={`num mt-0.5 text-[14px] font-semibold ${cls}`}>{v}</dd>
            </div>
          ))}
        </dl>

        {/* Parties */}
        <section className="mt-6 grid grid-cols-1 gap-4 text-[13px] sm:grid-cols-2 print:grid-cols-2">
          <div className="rounded-2xl border border-ink/10 p-4">
            <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">Billed to</div>
            <div className="mt-1.5 text-[15px] font-semibold">{s.parentName || 'Parent / guardian'}</div>
            {s.parentPhone && <div className="num mt-0.5 text-ink-soft">{s.parentPhone}</div>}
            {s.parentEmail && <div className="text-ink-soft">{s.parentEmail}</div>}
          </div>
          <div className="rounded-2xl border border-ink/10 p-4">
            <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">Student</div>
            <div className="mt-1.5 text-[15px] font-semibold">{s.name}</div>
            <div className="mt-0.5 text-ink-soft">
              <span className="num">{s.code}</span> · Roll {s.rollNumber}
            </div>
            <div className="text-ink-soft">
              {classNames.get(s.classId) ?? terms.Level} · {batch?.name}
            </div>
          </div>
        </section>

        {/* Line items */}
        <table className="mt-6 w-full border-separate border-spacing-0 text-[13px]">
          <thead>
            <tr className="text-left text-[11px] uppercase tracking-[0.12em] text-ink-muted">
              <th className="w-10 rounded-l-xl bg-cream-soft py-2.5 pl-4 font-semibold">#</th>
              <th className="bg-cream-soft py-2.5 font-semibold">Description</th>
              <th className="rounded-r-xl bg-cream-soft py-2.5 pr-4 text-right font-semibold">Amount</th>
            </tr>
          </thead>
          <tbody>
            {inv.items.map((it, i) => (
              <tr key={i}>
                <td className="num border-b border-ink/10 py-3.5 pl-4 align-top text-ink-muted">{i + 1}</td>
                <td className="border-b border-ink/10 py-3.5 align-top">
                  <div className="font-medium">{it.label.split(' · ')[0]}</div>
                  {it.label.includes(' · ') && <div className="text-[12px] text-ink-muted">{it.label.split(' · ').slice(1).join(' · ')}</div>}
                </td>
                <td className="num border-b border-ink/10 py-3.5 pr-4 text-right align-top">{formatRupees(it.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* Totals */}
        <div className="relative mt-4 flex justify-end">
          <dl className="w-full max-w-[280px] text-[13px]">
            <div className="flex justify-between py-1">
              <dt className="text-ink-muted">Subtotal</dt>
              <dd className="num">{formatRupees(inv.total)}</dd>
            </div>
            {isReceipt && (
              <div className="flex justify-between py-1">
                <dt className="text-ink-muted">Paid</dt>
                <dd className="num text-green">− {formatRupees(paid)}</dd>
              </div>
            )}
            <div className="mt-2 flex items-baseline justify-between border-t-2 border-ink pt-3">
              <dt className="font-semibold">{state === 'void' ? 'Cancelled' : isReceipt ? 'Balance due' : 'Amount due'}</dt>
              <dd className="num font-display text-[26px] font-extrabold leading-none">{formatRupees(state === 'void' ? 0 : inv.total - paid)}</dd>
            </div>
          </dl>
          {(isReceipt || state === 'void') && (
            <div
              className={`pointer-events-none absolute left-6 top-1 -rotate-[10deg] rounded-xl border-[3px] px-5 py-1.5 font-display text-[28px] font-extrabold uppercase tracking-[0.18em] opacity-80 ${stamp.cls}`}
              aria-hidden
            >
              {stamp.label}
            </div>
          )}
        </div>

        {/* How to pay / payment record */}
        {isReceipt ? (
          <section className="mt-7 rounded-2xl bg-green-tint p-4 text-[13px]">
            <span className="font-semibold text-green">Paid in full</span> on {formatDate(inv.paidOn ?? inv.issuedOn)} by {METHOD[inv.method ?? 'other']}
            {inv.reference ? <> · ref <span className="num">{inv.reference}</span></> : null}. Thank you!
          </section>
        ) : state === 'void' ? (
          <section className="mt-7 rounded-2xl bg-cream-soft p-4 text-[13px] font-semibold">This invoice was cancelled — nothing is due.</section>
        ) : (
          <section className="mt-7 flex items-center gap-5 rounded-2xl border border-ink/15 p-4 sm:p-5">
            <div className="min-w-0 flex-1 text-[13px]">
              <div className="font-display text-[15px] font-bold">How to pay</div>
              <p className="mt-1 text-ink-soft">
                Please pay <span className="num font-semibold text-ink">{formatRupees(inv.total)}</span> by{' '}
                <span className={`font-semibold ${state === 'overdue' ? 'text-danger' : 'text-ink'}`}>{formatDate(inv.dueOn)}</span>.
              </p>
              <ol className="mt-2 space-y-1 text-ink-soft">
                {center.billing.upiId && (
                  <li>
                    <span className="font-semibold text-ink">UPI:</span> scan the code{qr ? '' : ' (loading)'} or pay to{' '}
                    <span className="num font-semibold text-ink">{center.billing.upiId}</span> with the note <span className="num">{inv.number}</span>
                  </li>
                )}
                <li>
                  <span className="font-semibold text-ink">In person:</span> at the {center.name} office
                  {center.phone ? <>, or call <span className="num">{center.phone}</span></> : ''}
                </li>
              </ol>
              {!center.billing.upiId && (
                <p className="no-print mt-2 text-[12px] text-ink-muted">
                  Add a UPI ID in{' '}
                  <Link href="/settings#fees" className="font-semibold underline">
                    Fee settings
                  </Link>{' '}
                  to print a scan-to-pay code here.
                </p>
              )}
            </div>
            {qr && (
              <figure className="shrink-0 text-center">
                {/* eslint-disable-next-line @next/next/no-img-element -- generated data URL */}
                <img src={qr} alt={`UPI QR code to pay ${formatRupees(inv.total)}`} className="h-[120px] w-[120px] rounded-lg border border-ink/10 p-1" />
                <figcaption className="mt-1 text-[10px] text-ink-muted">Scan with any UPI app</figcaption>
              </figure>
            )}
          </section>
        )}

        {center.billing.note && <p className="mt-5 whitespace-pre-line text-[12px] leading-relaxed text-ink-muted">{center.billing.note}</p>}

        <footer className="mt-10 flex flex-wrap items-end justify-between gap-2 border-t border-ink/10 pt-4 text-[11px] text-ink-muted">
          <span>
            Thank you for choosing {center.name}.{center.phone ? ` Questions? ${center.phone}` : ''}
          </span>
          <span>Computer-generated · no signature required · {APP_NAME}</span>
        </footer>
      </article>
    </PrintFrame>
  );
}
