/**
 * What customers pay for (shared by the pricing page, Settings → Billing and the server's limits).
 * Prices are display copies of the products set up in Dodo Payments — change both together.
 */
export type PlanId = 'starter' | 'growth' | 'pro';
export type Interval = 'month' | 'year';

export interface Plan {
  id: PlanId;
  name: string;
  monthly: number; // USD
  yearly: number; // USD, billed once a year
  students: number | null; // active students allowed; null = unlimited
  blurb: string;
}

export const PLANS: Plan[] = [
  { id: 'starter', name: 'Starter', monthly: 9, yearly: 90, students: 300, blurb: 'For a single tutor or a small center.' },
  { id: 'growth', name: 'Growth', monthly: 19, yearly: 190, students: 1000, blurb: 'For established centers with several batches.' },
  { id: 'pro', name: 'Pro', monthly: 49, yearly: 490, students: null, blurb: 'For large centers. No student limit.' },
];

/** Every plan includes one branch; each extra branch is an add-on priced the same as the plan. */
export const branchPrice = (plan: Plan, interval: Interval) => (interval === 'year' ? plan.yearly : plan.monthly);

/** Everything every plan includes, so the cards only differ where plans really differ. */
export const INCLUDED = [
  'Students, batches and attendance',
  'Exams, marks and report cards',
  'Fees, invoices and receipts',
  'Parent portal and teacher app',
  'Google Meet class scheduling',
];

export const planById = (id: string | null | undefined) => PLANS.find((p) => p.id === id);

export const price = (plan: Plan, interval: Interval) => (interval === 'year' ? plan.yearly : plan.monthly);

export const usd = (n: number) => `$${n % 1 ? n.toFixed(2) : n}`;

/** The workspace's subscription as the app sees it (sent with /api/data and /api/auth/me). */
export interface BillingSummary {
  /** False when billing is switched off (local development), for the platform admin and for complimentary accounts. */
  required: boolean;
  /** On the free-access list: Pro plan without paying (unlimited students, one branch). */
  complimentary: boolean;
  status: string; // none | pending | active | past_due | on_hold | cancelled | failed | expired | paused
  plan: PlanId | null;
  interval: Interval | null;
  extraBranches: number;
  periodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  /** Plans/intervals that are set up in Dodo and can be bought right now. */
  available: { plan: PlanId; interval: Interval }[];
  limits: { students: number | null; branches: number | null };
  manageable: boolean;
  /** The 5-day free trial: can still be started, or when it ends / ended and on which plan. */
  trial: TrialInfo;
  /** Paying by hand (one-time payments for a month or a year). Absent on older servers. */
  prepaid?: PrepaidInfo;
}

export interface PrepaidInfo {
  /** Paying by hand is set up: these plans and intervals can be bought. */
  available: { plan: PlanId; interval: Interval }[];
  /** Paid time is running now. */
  active: boolean;
  /** Paid before, and that time is over. */
  ended: boolean;
  plan: PlanId | null;
  interval: Interval | null;
  until: string | null;
  daysLeft: number;
  /** Close to the end (2 days for a month, 7 for a year): time to pay again. */
  remind: boolean;
}

export interface TrialInfo {
  /** This academy hasn't had its free trial yet. */
  available: boolean;
  /** On the free trial right now. */
  active: boolean;
  /** Had a trial and it's over (and no plan is paid). */
  ended: boolean;
  endsAt: string | null;
  daysLeft: number;
  plan: PlanId | null;
  days: number;
}

/** Statuses that keep the app open (past_due is Dodo's grace period while a renewal is retried). */
export const OPEN_STATUSES = ['active', 'past_due'];

export function limitsFor(plan: PlanId | null, extraBranches: number, required: boolean) {
  if (!required) return { students: null, branches: null };
  const p = planById(plan);
  return { students: p ? p.students : 0, branches: 1 + Math.max(0, extraBranches) };
}
