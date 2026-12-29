/**
 * School fees (server only): fee parts per class, term bills, part payments and reminders.
 * A term bill IS the website's invoice record (same shape, "Paid" once fully paid); the term, the part
 * payments and the reminders are kept in app_* tables.
 */
import type { Query } from './db';

export interface FeeItem { label: string; amount: number }
export interface Payment { id: string; invoiceId: string; number: string; amount: number; method: string; reference: string; paidOn: string; at: string }

const parse = <T,>(d: unknown) => (typeof d === 'string' ? JSON.parse(d) : d) as T;

/** Clean fee parts: a name and a whole-rupee amount ≥ 0, at most 15 parts. */
export function cleanItems(v: unknown): FeeItem[] | null {
  if (!Array.isArray(v)) return null;
  const out: FeeItem[] = [];
  for (const x of v.slice(0, 15)) {
    const label = String((x as FeeItem)?.label ?? '').trim().slice(0, 60);
    const amount = Math.round(Number((x as FeeItem)?.amount));
    if (!label) continue;
    if (!Number.isFinite(amount) || amount < 0 || amount > 10_000_000) return null;
    out.push({ label, amount });
  }
  return out;
}

export async function feeStructure(q: Query, ws: string) {
  const { rows } = await q<{ class_id: string; items: unknown }>(`select class_id, items from app_fee_structure where workspace_id = $1`, [ws]);
  return Object.fromEntries(rows.map((r) => [r.class_id, parse<FeeItem[]>(r.items)])) as Record<string, FeeItem[]>;
}

/** invoiceId → term, for school term bills. */
export async function feeTerms(q: Query, ws: string) {
  const { rows } = await q<{ invoice_id: string; term: string }>(`select invoice_id, term from app_fee_term where workspace_id = $1`, [ws]);
  return new Map(rows.map((r) => [r.invoice_id, r.term]));
}

export async function feePayments(q: Query, ws: string, invoiceIds?: string[]): Promise<Payment[]> {
  const { rows } = invoiceIds
    ? await q<Record<string, unknown>>(`select * from app_fee_payments where workspace_id = $1 and invoice_id = any($2) order by created_at`, [ws, invoiceIds])
    : await q<Record<string, unknown>>(`select * from app_fee_payments where workspace_id = $1 order by created_at`, [ws]);
  return rows.map((r) => ({
    id: String(r.id), invoiceId: String(r.invoice_id), number: String(r.number), amount: Number(r.amount), method: String(r.method),
    reference: String(r.reference ?? ''), paidOn: String(r.paid_on), at: new Date(String(r.created_at)).toISOString(),
  }));
}

export async function feeReminders(q: Query, ws: string) {
  const { rows } = await q<{ invoice_id: string; sent_at: string }>(`select invoice_id, sent_at from app_fee_reminders where workspace_id = $1`, [ws]);
  return Object.fromEntries(rows.map((r) => [r.invoice_id, new Date(r.sent_at).toISOString()])) as Record<string, string>;
}
