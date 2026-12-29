/**
 * Optional tax on bills: VAT / GST % (server only).
 *
 * Off by default. When the Admin switches it on (name + %), every unpaid bill issued from that day on
 * — monthly fees and school term fees — gets ONE tax part (e.g. "VAT 5%") added to the bill itself
 * (the website's invoice record, like the late fee), so the parent's invoice and receipts show it.
 * Tax is worked out on the fee parts (not on a late fee). Bills already paid or part-paid are left alone,
 * and switching it off later keeps the tax on bills that already have it.
 */
import type { Query } from './db';
import { db } from './db';
import { getSetting, setSetting } from './appLeave';
import { feePayments } from './appFees';
import { LATE_LABEL } from './appLateFee';
import { decimalsOf, regionOf } from './appRegion';

export interface TaxSettings { enabled: boolean; name: string; percent: number; since: string }
export const TAX_DEFAULT: TaxSettings = { enabled: false, name: 'GST', percent: 0, since: '' };

interface Inv { id: string; issuedOn?: string; dueOn: string; items: { label: string; amount: number }[]; total: number; status: string }

const parse = <T>(d: unknown) => (typeof d === 'string' ? JSON.parse(d) : d) as T;

export const taxSettings = (q: Query, ws: string) => getSetting<TaxSettings>(q, ws, 'tax', TAX_DEFAULT);
export const saveTaxSettings = (q: Query, ws: string, s: TaxSettings) => setSetting(q, ws, 'tax', s);
export const taxLabel = (s: Pick<TaxSettings, 'name' | 'percent'>) => `${s.name || 'Tax'} ${s.percent}%`;

/** Adds the tax part to every unpaid bill issued since the tax was switched on. Returns how many. */
export async function applyTax(ws: string, today: string) {
  const { tx } = await db();
  return tx(async (q) => {
    const st = await taxSettings(q, ws);
    if (!st.enabled || !(st.percent > 0) || !st.since) return 0;
    const { rows } = await q<{ id: string; data: unknown }>(
      `select r.id, r.data from records r
        where r.workspace_id = $1 and r.kind = 'invoices' and r.data->>'status' = 'due'
          and coalesce(nullif(r.data->>'issuedOn', ''), r.data->>'dueOn') >= $2
          and not exists (select 1 from app_bill_tax t where t.workspace_id = r.workspace_id and t.invoice_id = r.id)`,
      [ws, st.since],
    );
    if (!rows.length) return 0;
    const paidSome = new Set((await feePayments(q, ws, rows.map((r) => r.id))).map((p) => p.invoiceId));
    const dec = decimalsOf(regionOf(ws).country.currency);
    const label = taxLabel(st);
    let added = 0;
    for (const r of rows) {
      const inv = parse<Inv>(r.data);
      if (!Array.isArray(inv.items) || paidSome.has(inv.id)) continue;
      const base = inv.items.filter((x) => x.label !== LATE_LABEL).reduce((n, x) => n + Number(x.amount || 0), 0);
      const amount = Math.round(((base * st.percent) / 100) * 10 ** dec) / 10 ** dec;
      if (!(amount > 0)) continue;
      const next = { ...inv, items: [...inv.items, { label, amount }], total: Math.round((Number(inv.total) + amount) * 10 ** dec) / 10 ** dec };
      // Saved without marking the institute "active" (this also runs on the timer).
      await q(`update records set data = $3::jsonb, updated_at = now() where workspace_id = $1 and kind = 'invoices' and id = $2`, [ws, inv.id, JSON.stringify(next)]);
      await q(`insert into app_bill_tax (workspace_id, invoice_id, label, amount, added_on) values ($1, $2, $3, $4, $5) on conflict do nothing`, [ws, inv.id, label, amount, today]);
      added++;
    }
    if (added) await q(`update workspaces set updated_at = now() where id = $1`, [ws]);
    return added;
  });
}
