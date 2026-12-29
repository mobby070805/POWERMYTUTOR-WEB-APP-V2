/**
 * Who may use the app right now (server only). Order of the gates a new owner walks through:
 *   verify their email (password sign-ups) → pay (Dodo subscription) → set up the center → app.
 * API routes enforce this; pages only redirect on it.
 */
import { type BillingSummary, type Interval, OPEN_STATUSES, type PlanId, limitsFor } from '@/lib/plans';
import { type SessionUser, getSession, hasFreeAccess, isComplimentary, json, sameOrigin } from './auth';
import { db } from './db';
import { availablePlans, dodoConfigured } from './dodo';
import { REMIND_DAYS, prepaidFor, prepaidPlans } from './prepaid';
import { TRIAL_DAYS, controlsFor, daysLeft, trialAvailable } from './trial';

export type Gate = 'verify' | 'billing' | null;

/** Billing is enforced in production, or locally once Dodo keys are present. */
export function billingEnforced() {
  return process.env.NODE_ENV === 'production' || process.env.BILLING_REQUIRED === 'true' || dodoConfigured();
}

interface WorkspaceRow {
  plan: PlanId | null;
  billing_interval: Interval | null;
  sub_status: string;
  extra_branches: number;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  dodo_customer_id: string | null;
}

export async function billingFor(user: SessionUser): Promise<BillingSummary> {
  const { rows } = await (await db()).query<WorkspaceRow>(
    `select plan, billing_interval, sub_status, extra_branches, current_period_end, cancel_at_period_end, dodo_customer_id from workspaces where id = $1`,
    [user.workspaceId],
  );
  const w = rows[0];
  const controls = await controlsFor(user.workspaceId);
  // Free access given by Super Admin counts like the free-access list: nothing to pay.
  const required = billingEnforced() && !hasFreeAccess(user.email) && !controls.freeAccess;
  const complimentary = billingEnforced() && (isComplimentary(user.email) || controls.freeAccess);
  const extra = Number(w?.extra_branches ?? 0);
  const subPaid = OPEN_STATUSES.includes(w?.sub_status ?? 'none');
  // Paid by hand (one-time payments): open until paid_until.
  const pre = await prepaidFor(user.workspaceId);
  const preLeft = daysLeft(pre.until);
  const preOpen = preLeft > 0;
  const paid = subPaid || preOpen;
  const left = daysLeft(controls.trialEndsAt);
  const onTrial = !paid && !complimentary && left > 0;
  const hadTrial = Boolean(controls.trialStartedAt || controls.trialEndsAt);
  const trialPlan = controls.trialPlan ?? (onTrial ? 'starter' : null);
  const planNow: PlanId | null = onTrial ? trialPlan : subPaid ? (w?.plan ?? null) : preOpen ? pre.plan : (w?.plan ?? pre.plan ?? null);
  return {
    required,
    complimentary,
    status: complimentary ? 'active' : onTrial ? 'trialing' : subPaid ? w!.sub_status : preOpen ? 'active' : pre.until ? 'expired' : (w?.sub_status ?? 'none'),
    plan: complimentary ? 'pro' : planNow,
    interval: subPaid ? (w?.billing_interval ?? null) : (pre.interval ?? w?.billing_interval ?? null),
    extraBranches: Number(w?.extra_branches ?? 0),
    periodEnd: subPaid ? (w?.current_period_end ? new Date(w.current_period_end).toISOString() : null) : (pre.until ?? (w?.current_period_end ? new Date(w.current_period_end).toISOString() : null)),
    cancelAtPeriodEnd: Boolean(w?.cancel_at_period_end),
    available: availablePlans(),
    // Complimentary = Pro: unlimited students, one branch. The admin has no limits at all.
    limits: complimentary ? { students: null, branches: 1 + extra } : limitsFor(planNow, extra, required),
    manageable: Boolean(w?.dodo_customer_id) && dodoConfigured(),
    trial: {
      available: !paid && !complimentary && !hadTrial && !pre.until && !w?.dodo_customer_id && (await trialAvailable(user.workspaceId, user.email, controls)),
      active: onTrial,
      // Once they have paid, "the trial has ended" no longer applies: an unpaid month is "the plan has ended".
      ended: hadTrial && !onTrial && !paid && !complimentary && !pre.until,
      endsAt: controls.trialEndsAt,
      daysLeft: onTrial ? left : 0,
      plan: hadTrial ? trialPlan : null,
      days: TRIAL_DAYS,
    },
    prepaid: {
      available: subPaid || complimentary ? [] : prepaidPlans(),
      active: preOpen && !subPaid,
      ended: Boolean(pre.until) && !preOpen && !subPaid && !complimentary,
      plan: pre.plan,
      interval: pre.interval,
      until: pre.until,
      daysLeft: preLeft,
      remind: preOpen && !subPaid && preLeft <= REMIND_DAYS[pre.interval ?? 'month'],
    },
  };
}

export function gateFor(user: SessionUser, billing: BillingSummary): Gate {
  if (!user.emailVerified) return 'verify';
  if (billing.required && !OPEN_STATUSES.includes(billing.status) && billing.status !== 'trialing') return 'billing';
  return null;
}

/** Where to send this user next: the first gate they haven't passed, else onboarding or the app. */
export async function nextPath(user: SessionUser) {
  const gate = gateFor(user, await billingFor(user));
  if (gate === 'verify') return '/verify-email';
  if (gate === 'billing') return '/billing';
  const { rows } = await (await db()).query(`select 1 from records where workspace_id = $1 and kind = 'centers' limit 1`, [user.workspaceId]);
  return rows.length ? '/dashboard' : '/onboarding';
}

/**
 * For API routes that read or change the workspace: signed in, email confirmed, plan paid.
 * Returns the user, or the response to send back.
 */
export async function requireAccess(req: import('next/server').NextRequest, mutating = false) {
  if (mutating && !sameOrigin(req)) return { error: json({ error: 'Bad origin.' }, 403) };
  const user = await getSession(req);
  if (!user) return { error: json({ error: 'Sign in required.' }, 401) };
  const gate = gateFor(user, await billingFor(user));
  if (gate) return { error: json({ error: gate === 'verify' ? 'Confirm your email first.' : 'Choose a plan to continue.', gate }, 403) };
  return { user };
}
