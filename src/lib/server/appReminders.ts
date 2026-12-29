/**
 * "Remind all unpaid": fee reminders by WhatsApp and email (server only).
 *
 * - One message per family (all of a child's unpaid months together), on WhatsApp AND email.
 * - The same family is reminded at most once every 3 days.
 * - WhatsApp only to parents who agreed to WhatsApp updates (Meta's rule), via an approved template.
 * - SAFETY SWITCH: nothing is really sent unless APP_MESSAGING_LIVE=true. Otherwise every message is
 *   recorded as 'test' so the owner can see exactly what would go out.
 * Reads the website's records; writes only to app_reminder_log.
 */
import { isConfigured as whatsappReady, sendTemplate } from '@/lib/whatsapp/cloud';
import { newId } from './auth';
import { db } from './db';
import { localToday, moneyText, nationalDigits, regionOf } from './appRegion';

const GAP_DAYS = 3;
export const messagingLive = () => process.env.APP_MESSAGING_LIVE === 'true';
const emailReady = () => Boolean(process.env.RESEND_API_KEY?.trim());
/** Approved Meta template for this message (7 body variables, in the order of templateParams below). */
const TEMPLATE = () => process.env.WHATSAPP_TEMPLATE_APP_FEE_REMINDER?.trim() || 'fee_reminder_app';

interface Student { id: string; centerId: string; name: string; parentName: string; parentPhone: string; parentEmail: string; status: string; whatsappOptIn?: boolean }
interface Invoice { id: string; centerId: string; studentId: string; month: string; dueOn: string; total: number; status: string }
interface Center { id: string; name: string; phone?: string }

export interface PlannedReminder {
  studentId: string;
  student: string;
  parent: string;
  amount: number;
  months: string[];
  dueOn: string;
  overdue: boolean;
  whatsapp: string | null; // phone, if it will get WhatsApp
  email: string | null; // address, if it will get email
  institute: string;
  phone: string;
  text: string;
}

export interface ReminderPlan {
  live: boolean;
  families: PlannedReminder[];
  skipped: { recentlyReminded: number; noContact: number };
  noWhatsappConsent: number;
  totals: { families: number; whatsapp: number; email: number; amount: number };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthLabel = (ym: string) => `${MONTHS[Number(ym.slice(5, 7)) - 1] ?? ''} ${ym.slice(0, 4)}`;
const dateLabel = (iso: string) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1] ?? ''} ${iso.slice(0, 4)}`;

/** WhatsApp numbers in international form without '+': the institute's country code + the number (India: 10 digits → 91XXXXXXXXXX). */
function waNumber(ws: string, phone: string) {
  const c = regionOf(ws).country;
  const d = nationalDigits(phone, c);
  return d.length >= c.digits[0] && d.length <= c.digits[1] ? `${c.dial}${d}` : '';
}

function messageFor(ws: string, r: Pick<PlannedReminder, 'parent' | 'student' | 'amount' | 'months' | 'overdue' | 'dueOn'>, institute: string, phone: string) {
  const months = r.months.map(monthLabel).join(', ');
  return (
    `Hello ${r.parent || 'Parent'}, this is a reminder that ${r.student}'s fee of ${moneyText(ws, r.amount)} for ${months} at ${institute} ` +
    `${r.overdue ? 'was' : 'is'} due on ${dateLabel(r.dueOn)}.` +
    (phone ? ` For any questions, please call ${phone}.` : '') +
    ` Please ignore if you have already paid.`
  );
}

/** Who would be reminded right now, and with what message. `centerId` 'all' = every branch. */
export async function planReminders(workspaceId: string, centerId: string): Promise<ReminderPlan> {
  const { query } = await db();
  const [{ rows: recs }, { rows: recent }] = await Promise.all([
    query<{ kind: string; data: unknown }>(`select kind, data from records where workspace_id = $1 and kind in ('students', 'invoices', 'centers')`, [workspaceId]),
    query<{ student_id: string }>(
      `select distinct student_id from app_reminder_log where workspace_id = $1 and status in ('sent', 'test') and sent_at > now() - make_interval(days => $2)`,
      [workspaceId, GAP_DAYS],
    ),
  ]);
  const parse = <T,>(d: unknown) => (typeof d === 'string' ? JSON.parse(d) : d) as T;
  const students = new Map<string, Student>();
  const centers = new Map<string, Center>();
  const invoices: Invoice[] = [];
  for (const r of recs) {
    if (r.kind === 'students') { const s = parse<Student>(r.data); students.set(s.id, s); }
    else if (r.kind === 'centers') { const c = parse<Center>(r.data); centers.set(c.id, c); }
    else { const i = parse<Invoice>(r.data); if (i.status === 'due') invoices.push(i); }
  }
  const remindedRecently = new Set(recent.map((r) => r.student_id));
  const byStudent = new Map<string, Invoice[]>();
  for (const i of invoices) {
    if (centerId !== 'all' && i.centerId !== centerId) continue;
    byStudent.set(i.studentId, [...(byStudent.get(i.studentId) ?? []), i]);
  }
  const today = localToday(workspaceId);
  const families: PlannedReminder[] = [];
  let recentlyReminded = 0;
  let noContact = 0;
  let noWhatsappConsent = 0;
  for (const [studentId, list] of byStudent) {
    const s = students.get(studentId);
    if (!s || s.status !== 'active') continue;
    if (remindedRecently.has(studentId)) { recentlyReminded++; continue; }
    const wa = s.whatsappOptIn ? waNumber(workspaceId, s.parentPhone) : '';
    if (!s.whatsappOptIn && s.parentPhone) noWhatsappConsent++;
    const email = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s.parentEmail ?? '') ? s.parentEmail.trim() : '';
    if (!wa && !email) { noContact++; continue; }
    list.sort((a, b) => a.dueOn.localeCompare(b.dueOn));
    const center = centers.get(s.centerId);
    const base = {
      studentId,
      student: s.name,
      parent: s.parentName,
      amount: list.reduce((n, i) => n + Number(i.total || 0), 0),
      months: [...new Set(list.map((i) => i.month))],
      dueOn: list[0].dueOn,
      overdue: list[0].dueOn < today,
    };
    const institute = center?.name ?? 'the institute';
    const phone = center?.phone ?? '';
    families.push({ ...base, whatsapp: wa || null, email: email || null, institute, phone, text: messageFor(workspaceId, base, institute, phone) });
  }
  families.sort((a, b) => Number(b.overdue) - Number(a.overdue) || b.amount - a.amount);
  return {
    live: messagingLive(),
    families,
    skipped: { recentlyReminded, noContact },
    noWhatsappConsent,
    totals: {
      families: families.length,
      whatsapp: families.filter((f) => f.whatsapp).length,
      email: families.filter((f) => f.email).length,
      amount: families.reduce((n, f) => n + f.amount, 0),
    },
  };
}

function emailHtml(text: string, institute: string) {
  const esc = (x: string) => x.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
  return `<!doctype html><html><body style="margin:0;background:#F5F1EA;font-family:Inter,Segoe UI,Arial,sans-serif;color:#1C1917">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:20px;padding:28px">
<tr><td style="font-size:12px;font-weight:600;letter-spacing:1.5px;color:#EA5A2A;text-transform:uppercase;padding-bottom:10px">${esc(institute)}</td></tr>
<tr><td style="font-weight:800;font-size:20px;padding-bottom:12px">Fee reminder</td></tr>
<tr><td style="font-size:15px;line-height:1.6;color:#44403C">${esc(text)}</td></tr>
<tr><td style="font-size:12px;color:#A8A29E;padding-top:22px">Sent via Power My Tutor</td></tr>
</table></td></tr></table></body></html>`;
}

/** Sends (or, in test mode, records) every planned reminder. */
export async function sendReminders(workspaceId: string, centerId: string) {
  const plan = await planReminders(workspaceId, centerId);
  const { query } = await db();
  const live = plan.live;
  const results = { sent: 0, test: 0, failed: 0, errors: [] as string[] };

  const log = (f: PlannedReminder, channel: string, recipient: string, status: string, error = '') =>
    query(`insert into app_reminder_log (id, workspace_id, student_id, channel, recipient, status, error, message, amount) values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`, [
      newId('rem'), workspaceId, f.studentId, channel, recipient, status, error.slice(0, 300), f.text, f.amount,
    ]);

  for (const f of plan.families) {
    const { institute, phone } = f;
    if (f.whatsapp) {
      if (!live) { await log(f, 'whatsapp', f.whatsapp, 'test'); results.test++; }
      else if (!whatsappReady()) { await log(f, 'whatsapp', f.whatsapp, 'failed', 'WhatsApp is not set up'); results.failed++; results.errors.push('WhatsApp is not set up yet.'); }
      else {
        const out = await sendTemplate({
          to: f.whatsapp,
          template: TEMPLATE(),
          params: [f.parent || 'Parent', f.student, moneyText(workspaceId, f.amount), f.months.map(monthLabel).join(', '), institute, dateLabel(f.dueOn), phone || '-'],
        });
        if (out.ok) { await log(f, 'whatsapp', f.whatsapp, 'sent'); results.sent++; }
        else { await log(f, 'whatsapp', f.whatsapp, 'failed', out.error); results.failed++; results.errors.push(out.error); }
      }
    }
    if (f.email) {
      if (!live) { await log(f, 'email', f.email, 'test'); results.test++; }
      else if (!emailReady()) { await log(f, 'email', f.email, 'failed', 'Email is not set up'); results.failed++; results.errors.push('Email is not set up yet.'); }
      else {
        try {
          const res = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY!.trim()}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              from: process.env.EMAIL_FROM?.trim() || 'Power My Tutor <no-reply@powermytutor.com>',
              to: [f.email],
              subject: `Fee reminder: ${f.student} · ${institute}`,
              html: emailHtml(f.text, institute),
              text: f.text,
            }),
          });
          if (res.ok) { await log(f, 'email', f.email, 'sent'); results.sent++; }
          else { const e = `Email ${res.status}`; await log(f, 'email', f.email, 'failed', e); results.failed++; results.errors.push(e); }
        } catch (e) {
          await log(f, 'email', f.email, 'failed', (e as Error).message); results.failed++; results.errors.push((e as Error).message);
        }
      }
    }
  }
  return { live, families: plan.families.length, ...results, errors: [...new Set(results.errors)].slice(0, 3) };
}

/** The last reminders sent for this institute (newest first). */
export async function reminderHistory(workspaceId: string) {
  const { rows } = await (await db()).query<{ sent_at: string; status: string; n: string; families: string }>(
    `select date_trunc('minute', sent_at) as sent_at, status, count(*) as n, count(distinct student_id) as families
       from app_reminder_log where workspace_id = $1
      group by 1, 2 order by 1 desc limit 10`,
    [workspaceId],
  );
  return rows.map((r) => ({ at: new Date(r.sent_at).toISOString(), status: r.status, messages: Number(r.n), families: Number(r.families) }));
}
