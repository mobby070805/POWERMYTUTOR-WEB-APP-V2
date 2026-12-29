/** Monthly fee invoices: who gets one, what it says, and whether it's paid. */
import { addDays, formatDate, formatRupees, todayISO, uid } from './format';
import type { Batch, BillingSettings, Center, Invoice, Student } from './types';

export function defaultBilling(code: string): BillingSettings {
  return {
    day: 1,
    dueDays: 10,
    autoCreate: true,
    channels: ['whatsapp', 'email'],
    upiId: '',
    prefix: (code || 'INV').toUpperCase(),
    note: '',
  };
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function monthLabel(month: string) {
  const [y, m] = month.split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}

export function shiftMonth(month: string, by: number) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + by, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** The date a month's invoices are raised, e.g. 2026-10 with day 5 → 2026-10-05. */
export function billingDate(month: string, billing: BillingSettings) {
  return `${month}-${String(Math.min(28, Math.max(1, billing.day))).padStart(2, '0')}`;
}

export type InvoiceState = 'paid' | 'due' | 'overdue' | 'void';

export function invoiceState(inv: Invoice, today = todayISO()): InvoiceState {
  if (inv.status === 'paid' || inv.status === 'void') return inv.status;
  return inv.dueOn < today ? 'overdue' : 'due';
}

/**
 * New invoices for a month: one per active student whose batch has a fee, who had joined by the
 * end of that billing month and doesn't already have one (or a cancelled one) for it.
 */
export function draftInvoices(center: Center, students: Student[], batches: Batch[], existing: Invoice[], month: string): Invoice[] {
  const issuedOn = billingDate(month, center.billing);
  // A cancelled invoice counts too — cancelling means "don't bill this student this month".
  const have = new Set(existing.filter((i) => i.month === month).map((i) => i.studentId));
  const feeOf = new Map(batches.map((b) => [b.id, b]));
  let seq = existing.filter((i) => i.month === month).length;
  const yymm = month.slice(2, 4) + month.slice(5, 7);
  return students
    .filter((s) => s.status === 'active' && !have.has(s.id) && (!s.joinedOn || s.joinedOn <= addDays(issuedOn, 27)) && (feeOf.get(s.batchId)?.fee ?? 0) > 0)
    .map((s) => {
      const b = feeOf.get(s.batchId)!;
      seq += 1;
      return {
        id: uid('inv'),
        centerId: center.id,
        studentId: s.id,
        number: `${center.billing.prefix || 'INV'}-${yymm}-${String(seq).padStart(3, '0')}`,
        month,
        issuedOn,
        dueOn: addDays(issuedOn, center.billing.dueDays),
        items: [{ label: `Tuition fee · ${b.name} · ${monthLabel(month)}`, amount: b.fee }],
        total: b.fee,
        status: 'due' as const,
      };
    });
}

export function upiLink(center: Center, inv: Invoice) {
  if (!center.billing.upiId) return '';
  const q = new URLSearchParams({ pa: center.billing.upiId, pn: center.name, am: String(inv.total), cu: 'INR', tn: inv.number });
  return `upi://pay?${q.toString()}`;
}

/** The text sent to a parent on WhatsApp or email. Staff see it before it goes. */
export function invoiceMessage(inv: Invoice, student: Student, center: Center, today = todayISO()) {
  const state = invoiceState(inv, today);
  const first = student.name.split(' ')[0];
  const lines = [
    `Hello ${student.parentName || 'Parent'},`,
    state === 'overdue'
      ? `A gentle reminder: ${first}'s fee for ${monthLabel(inv.month)} (${formatRupees(inv.total)}) was due on ${formatDate(inv.dueOn)}.`
      : `${first}'s fee for ${monthLabel(inv.month)} is ${formatRupees(inv.total)}, due by ${formatDate(inv.dueOn)}.`,
    `Invoice ${inv.number}.`,
    center.billing.upiId ? `Pay by UPI to ${center.billing.upiId} (note: ${inv.number}).` : '',
    'If you have already paid, please ignore this message. Thank you!',
    `— ${center.name}${center.phone ? `, ${center.phone}` : ''}`,
  ];
  return lines.filter(Boolean).join('\n');
}
