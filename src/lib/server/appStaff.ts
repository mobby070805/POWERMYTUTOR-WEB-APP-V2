/**
 * Teachers' attendance (check in / out), salary and salary payments, and expenses (server only).
 * All app-only tables; dates are India dates (YYYY-MM-DD).
 */
import type { Query } from './db';

export interface StaffDay { teacherId: string; day: string; inAt: string | null; outAt: string | null; source: string }
export interface SalaryPayment { id: string; teacherId: string; month: string; amount: number; method: string; reference: string; paidOn: string }
export interface Expense { id: string; category: string; amount: number; spentOn: string; note: string; fileId: string | null; centerId: string | null }

const iso = (v: unknown) => (v ? new Date(String(v)).toISOString() : null);

export async function staffDays(q: Query, ws: string, from: string, teacherId?: string): Promise<StaffDay[]> {
  const { rows } = teacherId
    ? await q<Record<string, unknown>>(`select * from app_staff_attendance where workspace_id = $1 and day >= $2 and teacher_id = $3 order by day desc`, [ws, from, teacherId])
    : await q<Record<string, unknown>>(`select * from app_staff_attendance where workspace_id = $1 and day >= $2 order by day desc`, [ws, from]);
  return rows.map((r) => ({ teacherId: String(r.teacher_id), day: String(r.day), inAt: iso(r.in_at), outAt: iso(r.out_at), source: String(r.source) }));
}

export async function salaries(q: Query, ws: string) {
  const { rows } = await q<{ teacher_id: string; monthly: string }>(`select teacher_id, monthly from app_salary where workspace_id = $1`, [ws]);
  return Object.fromEntries(rows.map((r) => [r.teacher_id, Number(r.monthly)])) as Record<string, number>;
}

export async function salaryPayments(q: Query, ws: string, teacherId?: string): Promise<SalaryPayment[]> {
  const { rows } = teacherId
    ? await q<Record<string, unknown>>(`select * from app_salary_payments where workspace_id = $1 and teacher_id = $2 order by created_at desc`, [ws, teacherId])
    : await q<Record<string, unknown>>(`select * from app_salary_payments where workspace_id = $1 order by created_at desc`, [ws]);
  return rows.map((r) => ({ id: String(r.id), teacherId: String(r.teacher_id), month: String(r.month), amount: Number(r.amount), method: String(r.method), reference: String(r.reference ?? ''), paidOn: String(r.paid_on) }));
}

export async function expenses(q: Query, ws: string, from: string): Promise<Expense[]> {
  const { rows } = await q<Record<string, unknown>>(`select * from app_expenses where workspace_id = $1 and spent_on >= $2 order by spent_on desc, created_at desc`, [ws, from]);
  return rows.map((r) => ({ id: String(r.id), category: String(r.category), amount: Number(r.amount), spentOn: String(r.spent_on), note: String(r.note ?? ''), fileId: r.file_id ? String(r.file_id) : null, centerId: r.center_id ? String(r.center_id) : null }));
}
