/**
 * Paying by hand (server only): the owner pays once for 1 month or 1 year with a one-time Dodo product;
 * nothing is charged automatically. Each payment adds 30 or 365 days to paid_until (on top of any days
 * still left, trial included). When paid_until passes, the app pauses for everyone until they pay again.
 *
 * Settings (all optional: without them the website's own subscription billing is used as before):
 *   DODO_ONETIME_{STARTER|GROWTH|PRO}        one-time product for 1 month
 *   DODO_ONETIME_{STARTER|GROWTH|PRO}_YEAR   one-time product for 1 year
 *
 * Payments are confirmed by asking Dodo directly (checkout → payment → succeeded, for this academy),
 * so no webhook is needed and nobody can unlock the app by calling our server with made-up data.
 */
import type { Interval, PlanId } from '@/lib/plans';
import { db } from './db';

const PLAN_IDS: PlanId[] = ['starter', 'growth', 'pro'];
const INTERVALS: Interval[] = ['month', 'year'];
export const PREPAID_DAYS: Record<Interval, number> = { month: 30, year: 365 };
/** Days before the end when the "pay again" reminder starts. */
export const REMIND_DAYS: Record<Interval, number> = { month: 2, year: 7 };

const env = (k: string) => process.env[k]?.trim() || '';
const base = () => (env('DODO_ENVIRONMENT') === 'live_mode' ? 'https://live.dodopayments.com' : 'https://test.dodopayments.com');

export function prepaidProduct(plan: PlanId, interval: Interval) {
  return env(`DODO_ONETIME_${plan.toUpperCase()}${interval === 'year' ? '_YEAR' : ''}`);
}

/** Plan + interval pairs that can be paid by hand right now. */
export function prepaidPlans() {
  const out: { plan: PlanId; interval: Interval }[] = [];
  if (!env('DODO_API_KEY')) return out;
  for (const plan of PLAN_IDS) for (const interval of INTERVALS) if (prepaidProduct(plan, interval)) out.push({ plan, interval });
  return out;
}

export const prepaidOn = () => prepaidPlans().length > 0;

async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${base()}${path}`, {
    method,
    headers: { Authorization: `Bearer ${env('DODO_API_KEY')}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store',
  });
  const text = await res.text();
  const json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  if (!res.ok) throw Object.assign(new Error(String(json.message || json.error || `Dodo error ${res.status}`)), { status: res.status });
  return json as T;
}

export interface Prepaid {
  plan: PlanId | null;
  interval: Interval | null;
  until: string | null;
}

export async function prepaidFor(workspaceId: string): Promise<Prepaid> {
  const { rows } = await (await db()).query<{ paid_plan: string | null; paid_interval: string | null; paid_until: string | Date | null }>(
    `select paid_plan, paid_interval, paid_until from app_workspace_controls where workspace_id = $1`,
    [workspaceId],
  );
  const r = rows[0];
  return {
    plan: PLAN_IDS.includes(r?.paid_plan as PlanId) ? (r!.paid_plan as PlanId) : null,
    interval: INTERVALS.includes(r?.paid_interval as Interval) ? (r!.paid_interval as Interval) : null,
    until: r?.paid_until ? new Date(r.paid_until).toISOString() : null,
  };
}

/** Opens Dodo's payment page for one month or one year of a plan. Returns the page's address. */
export async function startPrepaid(input: {
  workspaceId: string;
  userId: string;
  email: string;
  name: string;
  plan: PlanId;
  interval: Interval;
  returnUrl: string;
  cancelUrl: string;
}) {
  const product = prepaidProduct(input.plan, input.interval);
  if (!product) throw Object.assign(new Error('This plan can’t be paid yet.'), { status: 400 });
  const out = await call<{ session_id: string; checkout_url: string | null }>('POST', '/checkouts', {
    product_cart: [{ product_id: product, quantity: 1 }],
    customer: { email: input.email, name: input.name || input.email },
    metadata: { workspace_id: input.workspaceId, plan: input.plan, interval: input.interval, kind: 'prepaid' },
    return_url: input.returnUrl,
    cancel_url: input.cancelUrl,
  });
  if (!out.session_id || !out.checkout_url) throw new Error('No payment page returned.');
  await (await db()).query(
    `insert into app_prepaid_checkouts (session_id, workspace_id, plan, billing_interval, created_by) values ($1, $2, $3, $4, $5)`,
    [out.session_id, input.workspaceId, input.plan, input.interval, input.userId],
  );
  return out.checkout_url;
}

interface DodoCheckout {
  payment_id: string | null;
  payment_status: string | null;
}
interface DodoPayment {
  payment_id: string;
  status: string;
  total_amount: number;
  currency: string;
  metadata?: Record<string, string>;
}

/**
 * Asks Dodo about this academy's recent checkouts and adds the time for every one that is paid
 * and not counted yet. Safe to call any number of times: each payment is counted once.
 */
export async function confirmPrepaid(workspaceId: string): Promise<{ applied: number; pending: number }> {
  const { query, tx } = await db();
  const { rows } = await query<{ session_id: string; plan: PlanId; billing_interval: Interval }>(
    `select session_id, plan, billing_interval from app_prepaid_checkouts
      where workspace_id = $1 and applied_at is null and created_at > now() - interval '3 days'
      order by created_at`,
    [workspaceId],
  );
  let applied = 0;
  let pending = 0;
  for (const c of rows) {
    let pay: DodoPayment | null = null;
    try {
      const s = await call<DodoCheckout>('GET', `/checkouts/${encodeURIComponent(c.session_id)}`);
      if (!s.payment_id) {
        pending++;
        continue;
      }
      pay = await call<DodoPayment>('GET', `/payments/${encodeURIComponent(s.payment_id)}`);
    } catch (e) {
      console.error('prepaid confirm', (e as Error).message);
      pending++;
      continue;
    }
    // Only a finished payment for this academy counts.
    if (pay.status !== 'succeeded' || pay.metadata?.workspace_id !== workspaceId) {
      if (pay.status !== 'failed' && pay.status !== 'cancelled') pending++;
      continue;
    }
    const counted = await tx(async (q) => {
      await q(`insert into app_workspace_controls (workspace_id) values ($1) on conflict (workspace_id) do nothing`, [workspaceId]);
      const { rows: cur } = await q<{ paid_until: string | Date | null; trial_ends_at: string | Date | null }>(
        `select paid_until, trial_ends_at from app_workspace_controls where workspace_id = $1 for update`,
        [workspaceId],
      );
      // New time starts after whatever is left: paid days or free-trial days.
      const ms = (v: string | Date | null | undefined) => (v ? new Date(v).getTime() : 0);
      const start = Math.max(Date.now(), ms(cur[0]?.paid_until), ms(cur[0]?.trial_ends_at));
      const end = start + PREPAID_DAYS[c.billing_interval] * 86_400_000;
      const ins = await q(
        `insert into app_prepaid_payments (payment_id, workspace_id, session_id, plan, billing_interval, amount, currency, period_start, period_end)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9) on conflict (payment_id) do nothing returning payment_id`,
        [pay!.payment_id, workspaceId, c.session_id, c.plan, c.billing_interval, Math.round(pay!.total_amount || 0), pay!.currency || 'USD', new Date(start).toISOString(), new Date(end).toISOString()],
      );
      await q(`update app_prepaid_checkouts set payment_id = $2, applied_at = now() where session_id = $1`, [c.session_id, pay!.payment_id]);
      if (!ins.rows.length) return false;
      await q(
        `update app_workspace_controls set paid_plan = $2, paid_interval = $3, paid_until = $4, updated_at = now(), updated_by = 'payment' where workspace_id = $1`,
        [workspaceId, c.plan, c.billing_interval, new Date(end).toISOString()],
      );
      return true;
    });
    if (counted) applied++;
  }
  return { applied, pending };
}

export interface PrepaidPayment {
  id: string;
  plan: PlanId;
  interval: Interval;
  amount: number;
  currency: string;
  from: string;
  to: string;
  paidAt: string;
}

export async function prepaidHistory(workspaceId: string): Promise<PrepaidPayment[]> {
  const { rows } = await (await db()).query<{
    payment_id: string;
    plan: PlanId;
    billing_interval: Interval;
    amount: number;
    currency: string;
    period_start: string | Date;
    period_end: string | Date;
    paid_at: string | Date;
  }>(`select * from app_prepaid_payments where workspace_id = $1 order by paid_at desc limit 50`, [workspaceId]);
  return rows.map((r) => ({
    id: r.payment_id,
    plan: r.plan,
    interval: r.billing_interval,
    amount: Number(r.amount),
    currency: r.currency,
    from: new Date(r.period_start).toISOString(),
    to: new Date(r.period_end).toISOString(),
    paidAt: new Date(r.paid_at).toISOString(),
  }));
}
