import type { NextRequest } from 'next/server';
import { json, newId } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { DATE, ID, getRecord, requireOwner, todayIso, upsertRecord } from '@/lib/server/appOwner';
import { readSchool } from '@/lib/server/appSchool';
import { cleanItems, feePayments, feeStructure, feeTerms } from '@/lib/server/appFees';
import { familiesOf, notify } from '@/lib/server/appNotify';
import { moneyText } from '@/lib/server/appRegion';

export const dynamic = 'force-dynamic';

const METHODS = ['cash', 'upi', 'bank', 'card', 'cheque', 'other'];
const parse = <T,>(d: unknown) => (typeof d === 'string' ? JSON.parse(d) : d) as T;

interface Inv { id: string; centerId: string; studentId: string; number: string; month: string; issuedOn: string; dueOn: string; items: { label: string; amount: number }[]; total: number; status: string; paidOn?: string; method?: string; reference?: string }
interface Stu { id: string; centerId: string; name: string; classId: string; batchId: string; status: string }

/** The fee parts of every class. */
export async function GET(req: NextRequest) {
  const auth = await requireOwner(req);
  if (auth.error) return auth.error;
  const { query } = await db();
  return json({ structure: await feeStructure(query, auth.user.workspaceId) });
}

/**
 *   { action: 'structure', classId, items: [{ label, amount }] }       a class's fee parts
 *   { action: 'create', term, classIds, dueOn, preview? }               term bills for students without one
 *   { action: 'edit', invoiceId, items }                                 one student's bill amounts
 *   { action: 'pay', invoiceId, amount, method, reference?, paidOn? }    a (part) payment → receipt
 *   { action: 'remind', invoiceIds }                                     app reminder (once a day per bill)
 */
export async function POST(req: NextRequest) {
  const auth = await requireOwner(req);
  if (auth.error) return auth.error;
  const ws = auth.user.workspaceId;
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const action = String(b?.action ?? '');
  const { tx, query } = await db();

  if (action === 'structure') {
    const classId = String(b?.classId ?? '');
    const items = cleanItems(b?.items);
    if (!ID.test(classId) || !(await getRecord(query, ws, 'classes', classId))) return json({ error: 'Class not found.' }, 404);
    if (!items) return json({ error: 'Each amount must be a number of rupees.' }, 400);
    await query(
      `insert into app_fee_structure (workspace_id, class_id, items, updated_at) values ($1, $2, $3::jsonb, now())
       on conflict (workspace_id, class_id) do update set items = excluded.items, updated_at = now()`,
      [ws, classId, JSON.stringify(items)],
    );
    return json({ ok: true });
  }

  if (action === 'create') {
    const school = await readSchool(ws);
    const term = String(b?.term ?? '');
    const dueOn = String(b?.dueOn ?? '');
    const classIds = Array.isArray(b?.classIds) ? (b.classIds as unknown[]).map(String) : [];
    if (!school?.terms.includes(term)) return json({ error: 'Choose the term.' }, 400);
    if (!DATE.test(dueOn)) return json({ error: 'Choose the due date.' }, 400);
    if (!classIds.length) return json({ error: 'Choose at least one class.' }, 400);
    const preview = b?.preview === true;
    const out = await tx(async (q) => {
      const structure = await feeStructure(q, ws);
      const terms = await feeTerms(q, ws);
      const { rows: ir } = await q<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = 'invoices'`, [ws]);
      const invoices = ir.map((r) => parse<Inv>(r.data));
      // Students who already have this term's bill (a cancelled one counts: "don't bill them").
      const billed = new Set(invoices.filter((i) => terms.get(i.id) === term).map((i) => i.studentId));
      const { rows: sr } = await q<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = 'students'`, [ws]);
      const students = sr.map((r) => parse<Stu>(r.data)).filter((s) => s.status === 'active' && classIds.includes(s.classId) && !billed.has(s.id));
      const noFee = classIds.filter((c) => !(structure[c] ?? []).some((x) => x.amount > 0));
      const todo = students.filter((s) => (structure[s.classId] ?? []).some((x) => x.amount > 0));
      const total = todo.reduce((n, s) => n + (structure[s.classId] ?? []).reduce((m, x) => m + x.amount, 0), 0);
      // Classes that would get no bill because nobody is in them yet (named, so the screen can say so).
      const { rows: cr } = await q<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = 'classes'`, [ws]);
      const className = new Map(cr.map((r) => parse<{ id: string; name: string }>(r.data)).map((c) => [c.id, c.name]));
      const { rows: all } = await q<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = 'students'`, [ws]);
      const withKids = new Set(all.map((r) => parse<Stu>(r.data)).filter((s) => s.status === 'active').map((s) => s.classId));
      const empty = classIds.filter((c) => !withKids.has(c)).map((c) => className.get(c) ?? 'A class');
      if (preview) return { preview: { bills: todo.length, total, alreadyBilled: billed.size, classesWithoutFees: noFee.length, emptyClasses: empty } };
      const issuedOn = todayIso(ws);
      const month = issuedOn.slice(0, 7);
      const yymm = month.slice(2, 4) + month.slice(5, 7);
      const prefixOf = new Map<string, string>();
      let seq = invoices.filter((i) => i.month === month).length;
      for (const s of todo) {
        if (!prefixOf.has(s.centerId)) {
          const c = await getRecord<{ billing?: { prefix?: string } }>(q, ws, 'centers', s.centerId);
          prefixOf.set(s.centerId, c?.billing?.prefix || 'INV');
        }
        seq += 1;
        const items = (structure[s.classId] ?? []).filter((x) => x.amount > 0).map((x) => ({ label: `${x.label} · ${term}`, amount: x.amount }));
        const inv: Inv = {
          id: newId('inv'), centerId: s.centerId, studentId: s.id, number: `${prefixOf.get(s.centerId)}-${yymm}-${String(seq).padStart(3, '0')}`,
          month, issuedOn, dueOn, items, total: items.reduce((n, x) => n + x.amount, 0), status: 'due',
        };
        await upsertRecord(q, ws, 'invoices', inv.id, s.centerId, inv);
        await q(`insert into app_fee_term (workspace_id, invoice_id, term) values ($1, $2, $3)`, [ws, inv.id, term]);
      }
      return { created: todo.length, total };
    });
    return json({ ok: true, ...out });
  }

  if (action === 'create-month') {
    // Academies / tuition: this month's bills, one per active student whose batch has a monthly fee,
    // never twice for the same month (a cancelled bill counts) — the website's own rule.
    const month = String(b?.month ?? '');
    const dueOn = String(b?.dueOn ?? '');
    if (!/^\d{4}-\d{2}$/.test(month)) return json({ error: 'Choose the month.' }, 400);
    if (!DATE.test(dueOn)) return json({ error: 'Choose the due date.' }, 400);
    const centerId = b?.centerId && ID.test(String(b.centerId)) ? String(b.centerId) : '';
    const preview = b?.preview === true;
    const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const label = `${MON[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
    const out = await tx(async (q) => {
      const terms = await feeTerms(q, ws);
      const { rows: ir } = await q<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = 'invoices'`, [ws]);
      const invoices = ir.map((r) => parse<Inv>(r.data));
      const billed = new Set(invoices.filter((i) => i.month === month && !terms.has(i.id)).map((i) => i.studentId));
      const { rows: br } = await q<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = 'batches'`, [ws]);
      const batches = new Map(br.map((r) => parse<{ id: string; name: string; fee?: number; endDate?: string }>(r.data)).map((x) => [x.id, x]));
      const { rows: sr } = await q<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = 'students'`, [ws]);
      const active = sr.map((r) => parse<Stu & { joinedOn?: string }>(r.data)).filter((s) => s.status === 'active' && (!centerId || s.centerId === centerId));
      const lastDay = `${month}-28`;
      const todo = active.filter((s) => !billed.has(s.id) && (batches.get(s.batchId)?.fee ?? 0) > 0 && (!s.joinedOn || s.joinedOn <= lastDay));
      const noFee = active.filter((s) => !billed.has(s.id) && !((batches.get(s.batchId)?.fee ?? 0) > 0)).length;
      const total = todo.reduce((n, s) => n + (batches.get(s.batchId)?.fee ?? 0), 0);
      if (preview) return { preview: { bills: todo.length, total, alreadyBilled: billed.size, noFee } };
      const issuedOn = todayIso(ws);
      const yymm = month.slice(2, 4) + month.slice(5, 7);
      const prefixOf = new Map<string, string>();
      let seq = invoices.filter((i) => i.month === month).length;
      for (const s of todo) {
        if (!prefixOf.has(s.centerId)) {
          const c = await getRecord<{ billing?: { prefix?: string } }>(q, ws, 'centers', s.centerId);
          prefixOf.set(s.centerId, c?.billing?.prefix || 'INV');
        }
        seq += 1;
        const bt = batches.get(s.batchId)!;
        const items = [{ label: `Tuition fee · ${bt.name} · ${label}`, amount: bt.fee ?? 0 }];
        const inv: Inv = {
          id: newId('inv'), centerId: s.centerId, studentId: s.id, number: `${prefixOf.get(s.centerId)}-${yymm}-${String(seq).padStart(3, '0')}`,
          month, issuedOn, dueOn, items, total: bt.fee ?? 0, status: 'due',
        };
        await upsertRecord(q, ws, 'invoices', inv.id, s.centerId, inv);
      }
      return { created: todo.length, total };
    });
    return json({ ok: true, ...out });
  }

  const invoiceId = String(b?.invoiceId ?? '');
  if (action === 'edit' || action === 'pay') {
    if (!ID.test(invoiceId)) return json({ error: 'Bill not found.' }, 404);
    const out = await tx(async (q) => {
      const inv = await getRecord<Inv>(q, ws, 'invoices', invoiceId);
      if (!inv) return { error: 'Bill not found.', status: 404 };
      if (inv.status === 'void') return { error: 'This bill was cancelled.', status: 409 };
      const pays = await feePayments(q, ws, [invoiceId]);
      // A bill marked paid on the website (no app payments) counts as fully paid.
      const paid = pays.length ? pays.reduce((n, p) => n + p.amount, 0) : inv.status === 'paid' ? inv.total : 0;

      if (action === 'edit') {
        const items = cleanItems(b?.items);
        if (!items || !items.length) return { error: 'Add at least one fee part.', status: 400 };
        const total = items.reduce((n, x) => n + x.amount, 0);
        if (total < paid) return { error: `The total can’t be less than what’s already paid (${moneyText(ws, paid)}).`, status: 400 };
        const full = total === paid && paid > 0;
        await upsertRecord(q, ws, 'invoices', inv.id, inv.centerId, { ...inv, items, total, status: full ? 'paid' : 'due', ...(full ? {} : { paidOn: undefined }) });
        return { ok: true };
      }

      const amount = Math.round(Number(b?.amount) * 100) / 100;
      const method = String(b?.method ?? '');
      const reference = String(b?.reference ?? '').trim().slice(0, 80);
      const paidOn = DATE.test(String(b?.paidOn ?? '')) ? String(b?.paidOn) : todayIso(ws);
      const balance = Math.round((inv.total - paid) * 100) / 100;
      if (!METHODS.includes(method)) return { error: 'Choose how they paid.', status: 400 };
      if (!(amount > 0)) return { error: 'Enter the amount paid.', status: 400 };
      if (balance <= 0) return { error: 'This bill is already fully paid.', status: 409 };
      if (amount > balance) return { error: `That’s more than the balance (${moneyText(ws, balance)}).`, status: 400 };
      const id = newId('pay');
      const number = `${inv.number}-R${pays.length + 1}`;
      await q(
        `insert into app_fee_payments (id, workspace_id, invoice_id, number, amount, method, reference, paid_on) values ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [id, ws, invoiceId, number, amount, method, reference, paidOn],
      );
      // Fully paid → the website's record says Paid too (with the last payment's method and date).
      if (amount >= balance) {
        const websiteMethod = method === 'cheque' ? 'other' : method;
        await upsertRecord(q, ws, 'invoices', inv.id, inv.centerId, { ...inv, status: 'paid', paidOn, method: websiteMethod, ...(reference ? { reference } : {}) });
      }
      return { ok: true, paymentId: id, number, balance: Math.round((balance - amount) * 100) / 100 };
    });
    if ('error' in out) return json({ error: out.error }, out.status);
    return json(out);
  }

  if (action === 'remind') {
    const ids = Array.isArray(b?.invoiceIds) ? [...new Set((b.invoiceIds as unknown[]).map(String))].slice(0, 2000) : [];
    if (!ids.length) return json({ error: 'Nothing to remind.' }, 400);
    const { rows: ir } = await query<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = 'invoices' and id = any($2)`, [ws, ids]);
    const invoices = ir.map((r) => parse<Inv>(r.data)).filter((i) => i.status === 'due');
    const pays = await feePayments(query, ws, invoices.map((i) => i.id));
    const { rows: recent } = await query<{ invoice_id: string }>(
      `select invoice_id from app_fee_reminders where workspace_id = $1 and invoice_id = any($2) and sent_at > now() - interval '20 hours'`,
      [ws, invoices.map((i) => i.id)],
    );
    const skip = new Set(recent.map((r) => r.invoice_id));
    const terms = await feeTerms(query, ws);
    let sent = 0;
    for (const inv of invoices) {
      if (skip.has(inv.id)) continue;
      const balance = inv.total - pays.filter((p) => p.invoiceId === inv.id).reduce((n, p) => n + p.amount, 0);
      if (balance <= 0) continue;
      const s = await getRecord<{ name: string }>(query, ws, 'students', inv.studentId);
      const term = terms.get(inv.id);
      const overdue = inv.dueOn < todayIso(ws);
      await notify(ws, await familiesOf(ws, [inv.studentId]), {
        kind: 'fee',
        title: `${term ? `${term} fee` : 'Fee'} ${overdue ? 'overdue' : 'reminder'}: ${moneyText(ws, balance)}`,
        body: `${s?.name ?? 'Your child'}’s fee of ${moneyText(ws, balance)} ${overdue ? 'was due' : 'is due'} on ${inv.dueOn}. Tap to see the invoice.`,
        url: `/fee-invoice/${inv.id}`,
        dedupe: `feerem:${inv.id}:${todayIso(ws)}`,
      });
      await query(
        `insert into app_fee_reminders (workspace_id, invoice_id, sent_at) values ($1, $2, now()) on conflict (workspace_id, invoice_id) do update set sent_at = now()`,
        [ws, inv.id],
      );
      sent += 1;
    }
    return json({ ok: true, sent, skipped: skip.size });
  }

  return json({ error: 'Unknown action.' }, 400);
}
