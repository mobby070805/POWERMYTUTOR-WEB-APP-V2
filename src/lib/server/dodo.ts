/**
 * Dodo Payments (merchant of record) — subscriptions for the workspace (server only).
 *
 * Env:
 *   DODO_API_KEY                         secret API key (test or live)
 *   DODO_ENVIRONMENT                     test_mode | live_mode (default test_mode)
 *   DODO_WEBHOOK_SECRET                  whsec_… signing key of the webhook pointing at /api/billing/webhook
 *   DODO_PRODUCT_{STARTER|GROWTH|PRO}_{MONTHLY|YEARLY}   subscription product ids
 *   DODO_ADDON_BRANCH_{STARTER|GROWTH|PRO}_{MONTHLY|YEARLY}   extra-branch add-on ids, one per plan + period
 *   DODO_ADDON_BRANCH_{MONTHLY|YEARLY}   older one-price add-ons: still counted on existing subscriptions
 *
 * The app never trusts a redirect or a webhook body for access: both lead to a fresh
 * GET /subscriptions/{id} from Dodo, and the subscription's metadata must name this workspace.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Interval, PlanId } from '@/lib/plans';
import { PLANS } from '@/lib/plans';
import type { Query } from './db';

const env = (k: string) => process.env[k]?.trim() ?? '';

export function dodoConfigured() {
  return Boolean(env('DODO_API_KEY'));
}

const base = () => (env('DODO_ENVIRONMENT') === 'live_mode' ? 'https://live.dodopayments.com' : 'https://test.dodopayments.com');

const key = (interval: Interval) => (interval === 'year' ? 'YEARLY' : 'MONTHLY');

export function productId(plan: PlanId, interval: Interval) {
  return env(`DODO_PRODUCT_${plan.toUpperCase()}_${key(interval)}`);
}

/** Extra-branch add-on for one plan + period (each plan's branch costs the same as the plan). */
export function branchAddonId(plan: PlanId, interval: Interval) {
  return env(`DODO_ADDON_BRANCH_${plan.toUpperCase()}_${key(interval)}`);
}

/** Every add-on id that counts as an extra branch, including the older one-price add-ons existing subscriptions may still carry. */
function isBranchAddon(id: string) {
  if (!id) return false;
  const ids = [env('DODO_ADDON_BRANCH_MONTHLY'), env('DODO_ADDON_BRANCH_YEARLY')];
  for (const p of PLANS) for (const i of ['month', 'year'] as Interval[]) ids.push(branchAddonId(p.id, i));
  return ids.includes(id);
}

/** Plans whose product is configured, so the pricing page only offers what can be bought. */
export function availablePlans() {
  const out: { plan: PlanId; interval: Interval }[] = [];
  for (const p of PLANS) for (const i of ['month', 'year'] as Interval[]) if (productId(p.id, i)) out.push({ plan: p.id, interval: i });
  return out;
}

/** product id → plan + interval, for reading subscriptions back. */
export function planForProduct(id: string): { plan: PlanId; interval: Interval } | null {
  for (const p of PLANS) for (const i of ['month', 'year'] as Interval[]) if (id && productId(p.id, i) === id) return { plan: p.id, interval: i };
  return null;
}

async function call<T>(method: 'GET' | 'POST' | 'PATCH', path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${base()}${path}`, {
    method,
    headers: { Authorization: `Bearer ${env('DODO_API_KEY')}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store',
  });
  const text = await res.text();
  const json = text ? (JSON.parse(text) as unknown) : {};
  if (!res.ok) {
    const msg = (json as { message?: string; error?: string }).message || (json as { error?: string }).error || `Dodo error ${res.status}`;
    throw Object.assign(new Error(msg), { status: res.status });
  }
  return json as T;
}

export interface DodoSubscription {
  subscription_id: string;
  status: string;
  product_id: string;
  quantity: number;
  addons: { addon_id: string; quantity: number }[];
  customer: { customer_id: string; email: string; name: string };
  metadata: Record<string, string>;
  next_billing_date: string | null;
  cancel_at_next_billing_date: boolean;
}

export async function createCheckout(input: {
  plan: PlanId;
  interval: Interval;
  extraBranches: number;
  workspaceId: string;
  email: string;
  name: string;
  customerId?: string | null;
  returnUrl: string;
  cancelUrl: string;
}) {
  const addon = branchAddonId(input.plan, input.interval);
  const item: Record<string, unknown> = { product_id: productId(input.plan, input.interval), quantity: 1 };
  if (input.extraBranches > 0 && addon) item.addons = [{ addon_id: addon, quantity: input.extraBranches }];
  return call<{ session_id: string; checkout_url: string | null }>('POST', '/checkouts', {
    product_cart: [item],
    customer: input.customerId ? { customer_id: input.customerId } : { email: input.email, name: input.name || input.email },
    metadata: { workspace_id: input.workspaceId },
    return_url: input.returnUrl,
    cancel_url: input.cancelUrl,
  });
}

export function getSubscription(id: string) {
  return call<DodoSubscription>('GET', `/subscriptions/${encodeURIComponent(id)}`);
}

/** Switch plan/interval and/or the number of extra branches; the difference is charged now, pro-rated. */
export function changePlan(subscriptionId: string, input: { plan: PlanId; interval: Interval; extraBranches: number }) {
  const addon = branchAddonId(input.plan, input.interval);
  return call<unknown>('POST', `/subscriptions/${encodeURIComponent(subscriptionId)}/change-plan`, {
    product_id: productId(input.plan, input.interval),
    quantity: 1,
    proration_billing_mode: 'prorated_immediately',
    addons: input.extraBranches > 0 && addon ? [{ addon_id: addon, quantity: input.extraBranches }] : [],
  });
}

export function portalLink(customerId: string, returnUrl: string) {
  return call<{ link: string }>('POST', `/customers/${encodeURIComponent(customerId)}/customer-portal/session?return_url=${encodeURIComponent(returnUrl)}`);
}

/** Writes a subscription's state onto its workspace. Returns false if it doesn't belong to one. */
export async function applySubscription(q: Query, sub: DodoSubscription, expectWorkspace?: string) {
  const ws = sub.metadata?.workspace_id;
  if (!ws || (expectWorkspace && ws !== expectWorkspace)) return false;
  const known = planForProduct(sub.product_id);
  const extra = (sub.addons ?? []).filter((a) => isBranchAddon(a.addon_id)).reduce((n, a) => n + a.quantity, 0);
  const { rows } = await q<{ id: string }>(
    `update workspaces set
        plan = coalesce($2, plan), billing_interval = coalesce($3, billing_interval), sub_status = $4, extra_branches = $5,
        dodo_customer_id = $6, dodo_subscription_id = $7, current_period_end = $8, cancel_at_period_end = $9, billing_updated_at = now()
      where id = $1
        -- A second, older subscription must not overwrite the one the workspace is on now.
        and (dodo_subscription_id is null or dodo_subscription_id = $7 or sub_status not in ('active', 'past_due') or $4 in ('active', 'past_due'))
      returning id`,
    [
      ws,
      known?.plan ?? null,
      known?.interval ?? null,
      sub.status,
      extra,
      sub.customer?.customer_id ?? null,
      sub.subscription_id,
      sub.next_billing_date,
      Boolean(sub.cancel_at_next_billing_date),
    ],
  );
  return rows.length > 0;
}

/**
 * Standard Webhooks signature check: HMAC-SHA256 over "{id}.{timestamp}.{body}" with the
 * base64-decoded secret, compared against every "v1,<sig>" in the header; 5-minute replay window.
 */
export function verifyWebhook(headers: Headers, body: string) {
  const secret = env('DODO_WEBHOOK_SECRET');
  const id = headers.get('webhook-id');
  const ts = headers.get('webhook-timestamp');
  const sigs = headers.get('webhook-signature');
  if (!secret || !id || !ts || !sigs) return false;
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false;
  const keyBytes = Buffer.from(secret.startsWith('whsec_') ? secret.slice(6) : secret, 'base64');
  const expected = createHmac('sha256', keyBytes).update(`${id}.${ts}.${body}`).digest();
  return sigs.split(' ').some((part) => {
    const [v, sig] = part.split(',');
    if (v !== 'v1' || !sig) return false;
    const got = Buffer.from(sig, 'base64');
    return got.length === expected.length && timingSafeEqual(got, expected);
  });
}
