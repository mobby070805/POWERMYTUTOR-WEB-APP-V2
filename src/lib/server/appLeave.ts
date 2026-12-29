/**
 * Leave requests (server only).
 *
 *   Student leave: a parent asks; the child's CLASS teacher (the batch's teacher) approves or declines;
 *                  the Admin sees all (and decides only when the batch has no class teacher).
 *                  Approved leave still counts as absent; the teacher sees "On leave" when marking,
 *                  and no "absent" alert goes to the parent for those days.
 *   Teacher leave: a teacher asks the Admin. Each month the first N approved leave days are paid
 *                  (N = "paid leaves per month", default 1); the rest are unpaid and shown as a
 *                  suggested salary cut. The Admin can mark any leave "paid anyway".
 */
import type { Query } from './db';

export const REASONS = ['sick', 'family', 'travel', 'other'] as const;
export const REASON_LABEL: Record<string, string> = { sick: 'Sick', family: 'Family function', travel: 'Travel', other: 'Other' };
export const PAID_LEAVES_DEFAULT = 1;
/** How far back / ahead a leave can be asked for, and its longest length. */
export const BACK_DAYS = 7;
export const AHEAD_DAYS = 90;
export const MAX_LENGTH_DAYS = 60;

const parse = <T>(d: unknown) => (typeof d === 'string' ? JSON.parse(d) : d) as T;

export interface LeaveRow {
  id: string; center_id: string | null; kind: string; student_id: string; batch_id: string; teacher_id: string;
  from_date: string; to_date: string; reason: string; detail: string; file_ids: unknown; status: string; paid: boolean | null;
  decided_by: string; decided_at: string | null; decision_note: string; created_by: string; created_at: string;
}

// ── Settings (app_settings) ──────────────────────────────────────────────────────────

export async function getSetting<T>(q: Query, ws: string, key: string, fallback: T): Promise<T> {
  const { rows } = await q<{ value: unknown }>(`select value from app_settings where workspace_id = $1 and key = $2`, [ws, key]);
  return rows[0] ? { ...fallback, ...parse<T>(rows[0].value) } : fallback;
}

export async function setSetting(q: Query, ws: string, key: string, value: unknown) {
  await q(
    `insert into app_settings (workspace_id, key, value, updated_at) values ($1, $2, $3::jsonb, now())
     on conflict (workspace_id, key) do update set value = excluded.value, updated_at = now()`,
    [ws, key, JSON.stringify(value)],
  );
}

export async function paidLeavesPerMonth(q: Query, ws: string) {
  return (await getSetting(q, ws, 'leave', { paidPerMonth: PAID_LEAVES_DEFAULT })).paidPerMonth;
}

// ── Dates ─────────────────────────────────────────────────────────────────────────

export const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400_000);
export function eachDay(from: string, to: string) {
  const out: string[] = [];
  for (let d = from; d <= to && out.length <= MAX_LENGTH_DAYS + 1; d = addDays(d, 1)) out.push(d);
  return out;
}
export const daysInMonth = (ym: string) => new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).getUTCDate();

// ── Shapes ────────────────────────────────────────────────────────────────────────

export function toLeave(r: LeaveRow, extra: { name?: string; batch?: string; files?: unknown[]; decidedBy?: string } = {}) {
  return {
    id: r.id, kind: r.kind, studentId: r.student_id, batchId: r.batch_id, teacherId: r.teacher_id, centerId: r.center_id,
    name: extra.name ?? '', batch: extra.batch ?? '', from: r.from_date, to: r.to_date, days: daysBetween(r.from_date, r.to_date) + 1,
    reason: r.reason, detail: r.detail, files: extra.files ?? [], status: r.status, paid: r.paid,
    decidedBy: extra.decidedBy ?? '', decidedAt: r.decided_at ? new Date(r.decided_at).toISOString() : null, decisionNote: r.decision_note,
    at: new Date(r.created_at).toISOString(),
  };
}

/** Is this student on approved leave on this date? (for the attendance screen and the absent alert) */
export async function studentsOnLeave(q: Query, ws: string, studentIds: string[], date: string) {
  if (!studentIds.length) return new Set<string>();
  const { rows } = await q<{ student_id: string }>(
    `select student_id from app_leave where workspace_id = $1 and kind = 'student' and status = 'approved' and student_id = any($2) and from_date <= $3 and to_date >= $3`,
    [ws, studentIds, date],
  );
  return new Set(rows.map((r) => r.student_id));
}

/**
 * Teacher leave in one month: every approved leave day, which are paid and which unpaid.
 * "Paid anyway" days are always paid (and don't use the allowance); the other days use the monthly
 * allowance in date order; the rest are unpaid.
 */
export function monthLeave(rows: Pick<LeaveRow, 'from_date' | 'to_date' | 'status' | 'paid'>[], month: string, allowance: number) {
  const days = new Map<string, boolean | null>();
  for (const r of rows) {
    if (r.status !== 'approved') continue;
    for (const d of eachDay(r.from_date, r.to_date)) {
      if (!d.startsWith(month)) continue;
      // A day covered twice: "paid anyway" wins.
      if (!days.has(d) || r.paid === true) days.set(d, r.paid);
    }
  }
  let left = Math.max(0, allowance);
  let paid = 0;
  let unpaid = 0;
  for (const [, forced] of [...days.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    if (forced === true) paid++;
    else if (left > 0) {
      left--;
      paid++;
    } else unpaid++;
  }
  return { days: days.size, paid, unpaid };
}
