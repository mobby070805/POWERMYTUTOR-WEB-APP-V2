import type { NextRequest } from 'next/server';
import { json, newId } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { ID, realDay, requireOwner, todayIso } from '@/lib/server/appOwner';
import { expenses, salaryPayments } from '@/lib/server/appStaff';
import { feePayments } from '@/lib/server/appFees';

export const dynamic = 'force-dynamic';

const parse = <T,>(d: unknown) => (typeof d === 'string' ? JSON.parse(d) : d) as T;
const shift = (ym: string, n: number) => {
  const d = new Date(`${ym}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 7);
};

/**
 * Expenses of the last 6 months, and for each month: fees collected − (expenses + salaries paid) = profit.
 * Fees collected = every payment received in that month (part payments by their date; a bill marked
 * paid on the website counts on its paid date).
 */
export async function GET(req: NextRequest) {
  const auth = await requireOwner(req);
  if (auth.error) return auth.error;
  const ws = auth.user.workspaceId;
  const { query } = await db();
  const now = todayIso(ws).slice(0, 7);
  const months = [-5, -4, -3, -2, -1, 0].map((n) => shift(now, n));
  const from = `${months[0]}-01`;
  const list = await expenses(query, ws, from);
  const pays = await feePayments(query, ws);
  const withAppPayments = new Set(pays.map((p) => p.invoiceId));
  const { rows: ir } = await query<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = 'invoices' and data->>'status' = 'paid'`, [ws]);
  const websitePaid = ir.map((r) => parse<{ id: string; total: number; paidOn?: string }>(r.data)).filter((i) => !withAppPayments.has(i.id) && i.paidOn);
  const sal = (await salaryPayments(query, ws)).filter((p) => p.paidOn >= from);
  const summary = months.map((m) => {
    const fees = pays.filter((p) => p.paidOn.startsWith(m)).reduce((n, p) => n + p.amount, 0) + websitePaid.filter((i) => i.paidOn!.startsWith(m)).reduce((n, i) => n + Number(i.total), 0);
    const exp = list.filter((e) => e.spentOn.startsWith(m)).reduce((n, e) => n + e.amount, 0);
    const salaries = sal.filter((p) => p.paidOn.startsWith(m)).reduce((n, p) => n + p.amount, 0);
    const byCat: Record<string, number> = {};
    for (const e of list.filter((x) => x.spentOn.startsWith(m))) byCat[e.category] = (byCat[e.category] ?? 0) + e.amount;
    if (salaries) byCat.Salaries = (byCat.Salaries ?? 0) + salaries;
    return { month: m, fees, expenses: exp + salaries, profit: fees - exp - salaries, byCategory: byCat };
  });
  return json({ months: summary, expenses: list });
}

/**
 *   { action: 'add', category, amount, spentOn, note?, fileId?, centerId? }
 *   { action: 'delete', id }   (a mistaken entry)
 */
export async function POST(req: NextRequest) {
  const auth = await requireOwner(req);
  if (auth.error) return auth.error;
  const ws = auth.user.workspaceId;
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const { query } = await db();
  if (b?.action === 'delete') {
    await query(`delete from app_expenses where id = $1 and workspace_id = $2`, [String(b.id ?? ''), ws]);
    return json({ ok: true });
  }
  if (b?.action !== 'add') return json({ error: 'Unknown action.' }, 400);
  const category = String(b.category ?? '').trim().slice(0, 40);
  const amount = Math.round(Number(b.amount) * 100) / 100;
  const spentOn = String(b.spentOn ?? '');
  const note = String(b.note ?? '').trim().slice(0, 200);
  const fileId = b.fileId ? String(b.fileId) : null;
  const centerId = b.centerId && ID.test(String(b.centerId)) ? String(b.centerId) : null;
  if (!category) return json({ error: 'Choose a category.' }, 400);
  if (!(amount > 0) || amount > 100_000_000) return json({ error: 'Enter the amount.' }, 400);
  if (!realDay(spentOn)) return json({ error: 'Choose the date.' }, 400);
  if (fileId) {
    const { rows } = await query(`select 1 from app_files where workspace_id = $1 and id = $2`, [ws, fileId]);
    if (!rows.length) return json({ error: 'The bill photo is missing. Add it again.' }, 400);
  }
  const id = newId('exp');
  await query(`insert into app_expenses (id, workspace_id, center_id, category, amount, spent_on, note, file_id) values ($1, $2, $3, $4, $5, $6, $7, $8)`, [id, ws, centerId, category, amount, spentOn, note, fileId]);
  return json({ ok: true, id });
}
