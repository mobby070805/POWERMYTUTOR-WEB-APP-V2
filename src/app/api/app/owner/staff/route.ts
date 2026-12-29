import type { NextRequest } from 'next/server';
import { json, newId } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { ID, getRecord, realDay, realMonth, requireOwner, todayIso } from '@/lib/server/appOwner';
import { salaries, salaryPayments, staffDays } from '@/lib/server/appStaff';
import { notify } from '@/lib/server/appNotify';
import { localToday, moneyText } from '@/lib/server/appRegion';

export const dynamic = 'force-dynamic';

const METHODS = ['cash', 'upi', 'bank', 'cheque', 'other'];

/** Teachers' attendance (last ~2 months), monthly salaries and salary payments. */
export async function GET(req: NextRequest) {
  const auth = await requireOwner(req);
  if (auth.error) return auth.error;
  const ws = auth.user.workspaceId;
  const { query } = await db();
  const from = new Date(Date.parse(`${localToday(ws)}T00:00:00Z`) - 62 * 86400_000).toISOString().slice(0, 10);
  return json({ today: todayIso(ws), days: await staffDays(query, ws, from), salaries: await salaries(query, ws), payments: await salaryPayments(query, ws) });
}

/**
 *   { action: 'salary', teacherId, monthly }                              set a teacher's monthly salary
 *   { action: 'pay', teacherId, month: 'YYYY-MM', amount, method, reference?, paidOn? }   record a payment (payslip)
 */
export async function POST(req: NextRequest) {
  const auth = await requireOwner(req);
  if (auth.error) return auth.error;
  const ws = auth.user.workspaceId;
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const teacherId = String(b?.teacherId ?? '');
  const { query } = await db();
  const t = ID.test(teacherId) ? await getRecord<{ id: string; name: string }>(query, ws, 'teachers', teacherId) : null;
  if (!t) return json({ error: 'Teacher not found.' }, 404);

  if (b?.action === 'salary') {
    const monthly = Math.round(Number(b.monthly));
    if (!Number.isFinite(monthly) || monthly < 0 || monthly > 10_000_000) return json({ error: 'Enter the monthly salary in rupees.' }, 400);
    await query(
      `insert into app_salary (workspace_id, teacher_id, monthly, updated_at) values ($1, $2, $3, now())
       on conflict (workspace_id, teacher_id) do update set monthly = excluded.monthly, updated_at = now()`,
      [ws, teacherId, monthly],
    );
    return json({ ok: true });
  }
  if (b?.action === 'pay') {
    const month = String(b.month ?? '');
    const amount = Math.round(Number(b.amount) * 100) / 100;
    const method = String(b.method ?? '');
    const reference = String(b.reference ?? '').trim().slice(0, 80);
    const paidOn = realDay(String(b.paidOn ?? '')) ? String(b.paidOn) : todayIso(ws);
    if (!realMonth(month)) return json({ error: 'Choose the month.' }, 400);
    if (!(amount > 0) || amount > 10_000_000) return json({ error: 'Enter the amount paid.' }, 400);
    if (!METHODS.includes(method)) return json({ error: 'Choose how it was paid.' }, 400);
    const id = newId('sal');
    await query(
      `insert into app_salary_payments (id, workspace_id, teacher_id, month, amount, method, reference, paid_on) values ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [id, ws, teacherId, month, amount, method, reference, paidOn],
    );
    // The teacher is told (their payslip is in their app).
    const { rows } = await query<{ id: string }>(`select id from app_accounts where workspace_id = $1 and role = 'teacher' and links->>'teacherId' = $2 and active`, [ws, teacherId]);
    void notify(ws, rows.map((r) => ({ kind: 'account' as const, id: r.id })), {
      kind: 'salary', title: `Salary paid: ${moneyText(ws, amount)}`, body: 'Tap to see your payslip.', url: '/my-work', dedupe: `sal:${id}`,
    }).catch(() => undefined);
    return json({ ok: true, id });
  }
  return json({ error: 'Unknown action.' }, 400);
}
