/**
 * Late fee (server only).
 *
 * When the Admin switches it on (amount + grace days), every unpaid bill — monthly fees and school term
 * fees — gets ONE "Late fee" part added once it is still unpaid `graceDays` after its due date.
 * Only bills due on or after the day it was switched on (older overdue bills are left alone).
 * The part is added to the bill itself (the website's invoice record), so the website, the parent's
 * invoice and receipts all show it. The Admin can waive it: the part is removed again.
 */
import type { Query } from './db';
import { db } from './db';
import { getSetting, setSetting } from './appLeave';
import { feePayments } from './appFees';

export const LATE_LABEL = 'Late fee';
export interface LateFeeSettings { enabled: boolean; amount: number; graceDays: number; since: string }
export const LATE_DEFAULT: LateFeeSettings = { enabled: false, amount: 0, graceDays: 5, since: '' };

interface Inv { id: string; centerId: string | null; studentId: string; number: string; month: string; dueOn: string; items: { label: string; amount: number }[]; total: number; status: string; paidOn?: string }

const parse = <T>(d: unknown) => (typeof d === 'string' ? JSON.parse(d) : d) as T;
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);

export const lateFeeSettings = (q: Query, ws: string) => getSetting<LateFeeSettings>(q, ws, 'late_fee', LATE_DEFAULT);
export const saveLateFeeSettings = (q: Query, ws: string, s: LateFeeSettings) => setSetting(q, ws, 'late_fee', s);

/** Saves a bill without marking the institute "active" (this runs on its own timer). */
async function saveInvoice(q: Query, ws: string, inv: Inv) {
  await q(`update records set data = $4::jsonb, updated_at = now() where workspace_id = $1 and kind = $2 and id = $3`, [ws, 'invoices', inv.id, JSON.stringify(inv)]);
  await q(`update workspaces set updated_at = now() where id = $1`, [ws]);
}

/** Adds the late fee to every bill that is due for one. Returns how many were added. */
export async function applyLateFees(ws: string, today: string) {
  const { tx } = await db();
  return tx(async (q) => {
    const st = await lateFeeSettings(q, ws);
    if (!st.enabled || !(st.amount > 0) || !st.since) return 0;
    // Due on or after the switch-on day, and still unpaid graceDays later (due date < today − grace).
    const lastDue = addDays(today, -Math.max(0, st.graceDays) - 1);
    if (lastDue < st.since) return 0;
    const { rows } = await q<{ data: unknown }>(
      `select r.data from records r
        where r.workspace_id = $1 and r.kind = 'invoices' and r.data->>'status' = 'due'
          and r.data->>'dueOn' >= $2 and r.data->>'dueOn' <= $3
          and not exists (select 1 from app_late_fees f where f.workspace_id = r.workspace_id and f.invoice_id = r.id)`,
      [ws, st.since, lastDue],
    );
    let added = 0;
    for (const r of rows) {
      const inv = parse<Inv>(r.data);
      if (!Array.isArray(inv.items) || inv.items.some((x) => x.label === LATE_LABEL)) continue;
      const amount = Math.round(st.amount);
      await saveInvoice(q, ws, { ...inv, items: [...inv.items, { label: LATE_LABEL, amount }], total: Math.round((Number(inv.total) + amount) * 100) / 100 });
      await q(`insert into app_late_fees (workspace_id, invoice_id, amount, added_on) values ($1, $2, $3, $4) on conflict do nothing`, [ws, inv.id, amount, today]);
      added++;
    }
    return added;
  });
}

/** Removes the late fee from one bill (the Admin's "Waive"). */
export async function waiveLateFee(ws: string, invoiceId: string): Promise<{ ok: true } | { error: string; status: number }> {
  const { tx } = await db();
  return tx(async (q) => {
    const { rows: lf } = await q<{ amount: string; waived_at: string | null }>(`select amount, waived_at from app_late_fees where workspace_id = $1 and invoice_id = $2`, [ws, invoiceId]);
    if (!lf[0]) return { error: 'This bill has no late fee.', status: 404 };
    if (lf[0].waived_at) return { error: 'This late fee was already waived.', status: 409 };
    const { rows } = await q<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = 'invoices' and id = $2`, [ws, invoiceId]);
    if (!rows[0]) return { error: 'Bill not found.', status: 404 };
    const inv = parse<Inv>(rows[0].data);
    const part = inv.items.find((x) => x.label === LATE_LABEL);
    const amount = part ? Number(part.amount) : 0;
    const total = Math.round((Number(inv.total) - amount) * 100) / 100;
    const pays = await feePayments(q, ws, [invoiceId]);
    const paid = pays.reduce((n, p) => n + p.amount, 0);
    if (inv.status === 'paid' && !pays.length) return { error: 'This bill is already paid.', status: 409 };
    if (paid > total) return { error: 'The late fee is already paid, so it can’t be waived.', status: 409 };
    const full = paid > 0 && paid >= total;
    await saveInvoice(q, ws, { ...inv, items: inv.items.filter((x) => x.label !== LATE_LABEL), total, status: full ? 'paid' : inv.status, ...(full && !inv.paidOn ? { paidOn: pays[pays.length - 1]?.paidOn } : {}) });
    await q(`update app_late_fees set waived_at = now() where workspace_id = $1 and invoice_id = $2`, [ws, invoiceId]);
    return { ok: true as const };
  });
}

/** Late fees added (newest first), with the bill and student, for the Admin's list. */
export async function lateFeeList(q: Query, ws: string) {
  const { rows } = await q<{ invoice_id: string; amount: string; added_on: string; waived_at: string | null }>(
    `select invoice_id, amount, added_on, waived_at from app_late_fees where workspace_id = $1 order by added_on desc, created_at desc limit 200`,
    [ws],
  );
  if (!rows.length) return [];
  const { rows: inv } = await q<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = 'invoices' and id = any($2)`, [ws, rows.map((r) => r.invoice_id)]);
  const bills = new Map(inv.map((r) => parse<Inv>(r.data)).map((i) => [i.id, i]));
  const { rows: st } = await q<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = 'students'`, [ws]);
  const names = new Map(st.map((r) => parse<{ id: string; name: string }>(r.data)).map((s) => [s.id, s.name]));
  return rows.map((r) => {
    const b = bills.get(r.invoice_id);
    return {
      invoiceId: r.invoice_id, amount: Number(r.amount), addedOn: r.added_on, waived: !!r.waived_at,
      number: b?.number ?? '', studentId: b?.studentId ?? '', student: names.get(b?.studentId ?? '') ?? 'Student', centerId: b?.centerId ?? null,
      dueOn: b?.dueOn ?? '', status: b?.status ?? '', total: b?.total ?? 0,
    };
  });
}
