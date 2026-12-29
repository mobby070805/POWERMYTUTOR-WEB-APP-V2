/**
 * WhatsApp Business messaging: what a message costs the center, who should get one, and the exact
 * variables for the Meta-approved templates. Pure functions — used by the app now and by the server
 * job (Railway cron) that sends invoices on the billing day once the backend is live.
 */
import { invoiceState, monthLabel } from './billing';
import { daysBetween, formatDate, formatRupees, todayISO, whatsappNumber } from './format';
import type { Center, Invoice, MessageKind, MessageLog, MessagingSettings, Student } from './types';

/**
 * What Power My Tutor charges a center per WhatsApp message, in paise. This is YOUR price:
 * Meta's per-message rate for utility templates in India plus your margin. Set it with
 * NEXT_PUBLIC_WA_PRICE_PAISE after checking Meta's current rate card. The default is a placeholder.
 */
export const PRICE_PAISE = Math.max(0, Number(process.env.NEXT_PUBLIC_WA_PRICE_PAISE ?? 50) || 50);

/** Template names as approved in WhatsApp Manager. See docs/WHATSAPP.md for their exact wording. */
export const TEMPLATES: Record<MessageKind, string> = {
  invoice: process.env.NEXT_PUBLIC_WA_TEMPLATE_INVOICE || 'fee_invoice',
  reminder: process.env.NEXT_PUBLIC_WA_TEMPLATE_REMINDER || 'fee_reminder',
};

export function defaultMessaging(): MessagingSettings {
  return { autoSendInvoices: false, reminderAfterDays: 3, balancePaise: 0 };
}

export function messagingOf(center: Center): MessagingSettings {
  return { ...defaultMessaging(), ...center.messaging };
}

export function formatPaise(paise: number) {
  const r = paise / 100;
  return `₹${r.toLocaleString('en-IN', { minimumFractionDigits: r % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
}

/** Template variables can't contain line breaks, tabs or runs of spaces, and can't be empty. */
function clean(v: string, fallback = '-') {
  const s = v.replace(/[\n\t]+/g, ' ').replace(/ {4,}/g, '   ').trim();
  return s || fallback;
}

function amount(inv: Invoice) {
  return formatRupees(inv.total);
}

function payLine(center: Center, inv: Invoice) {
  return center.billing.upiId ? `UPI ${center.billing.upiId} (note ${inv.number})` : `the ${center.name} office`;
}

/**
 * Body variables, in order, for:
 * fee_invoice  — "Hello {{1}}, {{2}}'s fee at {{3}} for {{4}} is {{5}}, due by {{6}}. Invoice {{7}}. Pay to {{8}}. …"
 * fee_reminder — "Hello {{1}}, a reminder that {{2}}'s fee at {{3}} for {{4}} ({{5}}) was due on {{6}}. Invoice {{7}}. Pay to {{8}}. …"
 */
export function templateParams(inv: Invoice, student: Student, center: Center) {
  return [
    clean(student.parentName, 'Parent'),
    clean(student.name.split(' ')[0]),
    clean(center.name),
    clean(monthLabel(inv.month)),
    amount(inv),
    clean(formatDate(inv.dueOn)),
    clean(inv.number),
    clean(payLine(center, inv)),
  ];
}

export interface PlannedMessage {
  invoice: Invoice;
  student: Student;
  to: string;
  params: string[];
}

export interface SendPlan {
  ready: PlannedMessage[];
  noConsent: Student[];
  noPhone: Student[];
  /** Already sent (invoices) or reminded recently (reminders). */
  done: number;
}

/**
 * Who gets a message now.
 * invoice: unpaid invoices of the month not yet sent on WhatsApp.
 * reminder: overdue invoices (any month) past the reminder delay that haven't had a reminder in 7 days.
 */
export function planMessages(
  kind: MessageKind,
  invoices: Invoice[],
  studentById: Map<string, Student>,
  center: Center,
  log: MessageLog[],
  opts: { month?: string; today?: string } = {},
): SendPlan {
  const today = opts.today ?? todayISO();
  const settings = messagingOf(center);
  const plan: SendPlan = { ready: [], noConsent: [], noPhone: [], done: 0 };
  const lastReminder = new Map<string, string>();
  for (const m of log) {
    if (m.kind === 'reminder' && m.invoiceId && m.status !== 'failed') {
      const prev = lastReminder.get(m.invoiceId);
      if (!prev || m.at > prev) lastReminder.set(m.invoiceId, m.at);
    }
  }

  for (const inv of invoices) {
    const state = invoiceState(inv, today);
    if (kind === 'invoice') {
      if (inv.month !== (opts.month ?? today.slice(0, 7)) || (state !== 'due' && state !== 'overdue')) continue;
      if (inv.sentVia?.includes('whatsapp')) {
        plan.done++;
        continue;
      }
    } else {
      if (state !== 'overdue') continue;
      const delay = Math.max(1, settings.reminderAfterDays);
      if (daysBetween(inv.dueOn, today) < delay) continue;
      const last = lastReminder.get(inv.id);
      if (last && daysBetween(last.slice(0, 10), today) < 7) {
        plan.done++;
        continue;
      }
    }
    const student = studentById.get(inv.studentId);
    if (!student) continue;
    const to = student.parentPhone ? whatsappNumber(student.parentPhone) : '';
    if (to.length < 11) plan.noPhone.push(student);
    else if (!student.whatsappOptIn) plan.noConsent.push(student);
    else plan.ready.push({ invoice: inv, student, to, params: templateParams(inv, student, center) });
  }
  return plan;
}

/** Shape of POST /api/whatsapp/send. */
export interface SendRequest {
  messages: { ref: string; to: string; template: string; params: string[] }[];
}

export interface SendResult {
  ref: string;
  ok: boolean;
  id?: string;
  error?: string;
}

/** Shape of GET /api/whatsapp/status — never includes secrets. */
export interface WhatsAppStatus {
  configured: boolean;
  /** Sending from the browser is allowed only in local development until sign-in exists. */
  canSend: boolean;
  sender: string;
  reason?: string;
}
