/**
 * The 5-day free trial (server only). Same rules on the website and in the app:
 * a new academy picks a plan → 5 free days on that plan (no card) → from day 6 nothing opens
 * (Admin, teachers, parents) until a plan is paid. One trial per academy and per email, ever.
 * Stored in app_workspace_controls (trial_ends_at is the same column Super Admin uses to extend a trial).
 */
import type { PlanId } from '@/lib/plans';
import { db } from './db';

export const TRIAL_DAYS = 5;
const PLAN_IDS: PlanId[] = ['starter', 'growth', 'pro'];

export interface Controls {
  trialEndsAt: string | null;
  trialPlan: PlanId | null;
  trialStartedAt: string | null;
  freeAccess: boolean;
  blocked: boolean;
}

export async function controlsFor(workspaceId: string): Promise<Controls> {
  const { rows } = await (await db()).query<{ trial_ends_at: string | Date | null; trial_plan: string | null; trial_started_at: string | Date | null; free_access: boolean; blocked: boolean }>(
    `select trial_ends_at, trial_plan, trial_started_at, free_access, blocked from app_workspace_controls where workspace_id = $1`,
    [workspaceId],
  );
  const c = rows[0];
  const iso = (v: string | Date | null | undefined) => (v ? new Date(v).toISOString() : null);
  return {
    trialEndsAt: iso(c?.trial_ends_at),
    trialPlan: PLAN_IDS.includes(c?.trial_plan as PlanId) ? (c!.trial_plan as PlanId) : null,
    trialStartedAt: iso(c?.trial_started_at),
    freeAccess: Boolean(c?.free_access),
    blocked: Boolean(c?.blocked),
  };
}

/** Whole days left, counting today: 5 on the first day, 1 on the last. 0 once it has ended. */
export function daysLeft(endsAt: string | null, now = Date.now()) {
  if (!endsAt) return 0;
  const ms = Date.parse(endsAt) - now;
  return ms > 0 ? Math.ceil(ms / 86_400_000) : 0;
}

async function emailUsed(email: string) {
  const { rows } = await (await db()).query(`select 1 from app_trial_emails where email = $1`, [email.toLowerCase()]);
  return rows.length > 0;
}

/** Whether this academy can still start its free trial. */
export async function trialAvailable(workspaceId: string, email: string, c?: Controls) {
  const controls = c ?? (await controlsFor(workspaceId));
  if (controls.trialStartedAt || controls.trialEndsAt) return false;
  return !(await emailUsed(email));
}

/** Starts the free trial on the plan they picked. Error message when it can't. */
export async function startTrial(workspaceId: string, email: string, plan: string): Promise<{ endsAt: string } | { error: string }> {
  if (!PLAN_IDS.includes(plan as PlanId)) return { error: 'Choose a plan.' };
  const { tx } = await db();
  return tx(async (q) => {
    const { rows } = await q<{ trial_started_at: string | null; trial_ends_at: string | null }>(
      `select trial_started_at, trial_ends_at from app_workspace_controls where workspace_id = $1 for update`,
      [workspaceId],
    );
    if (rows[0]?.trial_started_at || rows[0]?.trial_ends_at) return { error: 'Your free trial has already been used. Choose a plan to continue.' };
    const used = await q(`select 1 from app_trial_emails where email = $1`, [email.toLowerCase()]);
    if (used.rows.length) return { error: 'This email has already had a free trial. Choose a plan to continue.' };
    const ends = new Date(Date.now() + TRIAL_DAYS * 86_400_000).toISOString();
    await q(
      `insert into app_workspace_controls (workspace_id, trial_ends_at, trial_plan, trial_started_at, updated_at, updated_by)
       values ($1, $2, $3, now(), now(), 'trial')
       on conflict (workspace_id) do update set trial_ends_at = excluded.trial_ends_at, trial_plan = excluded.trial_plan,
         trial_started_at = excluded.trial_started_at, updated_at = now(), updated_by = 'trial'`,
      [workspaceId, ends, plan],
    );
    await q(`insert into app_trial_emails (email, workspace_id) values ($1, $2) on conflict (email) do nothing`, [email.toLowerCase(), workspaceId]);
    return { endsAt: ends };
  });
}
