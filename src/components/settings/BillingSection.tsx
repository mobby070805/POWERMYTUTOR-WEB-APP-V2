'use client';

import { ExternalLink, Loader2, Minus, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { BranchNote, IntervalSwitch, PlanCards } from '@/components/billing/PlanCards';
import { Modal } from '@/components/ui/Modal';
import { CardHeader, ProgressBar } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';
import { type BillingSummary, branchPrice, type Interval, type PlanId, planById, price, usd } from '@/lib/plans';
import { useAccount, useStore } from '@/lib/store';

const STATUS: Record<string, string> = {
  active: 'Active',
  past_due: 'Payment retrying',
  on_hold: 'On hold',
  cancelled: 'Cancelled',
  expired: 'Expired',
  failed: 'Payment failed',
  pending: 'Pending',
  paused: 'Paused',
  trialing: 'Free trial',
  none: 'No plan',
};

const date = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

/** Settings → Billing: the plan, what it allows, extra branches, and Dodo's portal for card / invoices / cancelling. */
export function BillingSection() {
  const account = useAccount();
  const { data, centers } = useStore();
  const toast = useToast();
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const b = account?.billing;
  const [branches, setBranches] = useState(b?.extraBranches ?? 0);
  const [interval, setInterval] = useState<Interval>(b?.interval ?? 'month');
  if (!account || !b) return null;

  const plan = planById(b.plan);
  const owner = account.user.role === 'owner';
  const activeStudents = data.students.filter((s) => s.status === 'active').length;
  const iv = b.interval ?? 'month';
  const addon = plan ? branchPrice(plan, iv) : 0;
  const per = iv === 'year' ? 'year' : 'month';
  const total = plan ? price(plan, iv) + b.extraBranches * addon : 0;
  const branchesChanged = branches !== b.extraBranches;
  const minBranches = Math.max(0, centers.length - 1);

  async function change(body: { plan?: PlanId; interval?: Interval; extraBranches?: number }, done: string) {
    setBusy(body.plan ?? 'branches');
    try {
      const res = await fetch('/api/billing/change', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = (await res.json().catch(() => ({}))) as { billing?: BillingSummary; error?: string };
      if (!res.ok || !json.billing) throw new Error(json.error || 'Couldn’t change the plan.');
      account!.setBilling(json.billing);
      setBranches(json.billing.extraBranches);
      setPicking(false);
      toast(done);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Couldn’t change the plan.', 'error');
    } finally {
      setBusy(null);
    }
  }

  async function portal() {
    setBusy('portal');
    const res = await fetch('/api/billing/portal', { method: 'POST' });
    const json = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
    setBusy(null);
    if (!res.ok || !json.url) return toast(json.error || 'Couldn’t open billing.', 'error');
    window.location.href = json.url;
  }

  return (
    <section id="billing" className="card card-pad scroll-mt-24">
      <CardHeader title="Billing" sub="Your plan, what it includes and how you pay." />

      {b.status === 'trialing' ? (
        <TrialBilling b={b} activeStudents={activeStudents} />
      ) : b.prepaid?.active ? (
        <PrepaidBilling b={b} activeStudents={activeStudents} />
      ) : b.complimentary ? (
        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-2xl bg-cream-soft p-4">
            <span className="text-[12px] font-medium text-ink-muted">Plan</span>
            <p className="mt-1 font-display text-lg font-extrabold">Pro</p>
            <p className="text-[13px] text-ink-soft">Complimentary · no payment needed</p>
          </div>
          <div className="rounded-2xl bg-cream-soft p-4">
            <span className="text-[12px] font-medium text-ink-muted">Active students</span>
            <p className="num mt-1 font-display text-lg font-extrabold">
              {activeStudents}
              <span className="text-[13px] font-medium text-ink-muted"> / unlimited</span>
            </p>
          </div>
          <div className="rounded-2xl bg-cream-soft p-4">
            <span className="text-[12px] font-medium text-ink-muted">Branches</span>
            <p className="num mt-1 font-display text-lg font-extrabold">
              {centers.length}
              <span className="text-[13px] font-medium text-ink-muted"> / {b.limits.branches ?? 1}</span>
            </p>
            <p className="text-[13px] text-ink-soft">Need another? Contact us.</p>
          </div>
        </div>
      ) : !b.required ? (
        <p className="mt-4 rounded-2xl bg-cream-soft p-4 text-sm text-ink-soft">Platform admin — no subscription needed, and no limits on students or branches.</p>
      ) : (
        <>
          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-2xl bg-cream-soft p-4">
              <span className="text-[12px] font-medium text-ink-muted">Plan</span>
              <p className="mt-1 font-display text-lg font-extrabold">{plan?.name ?? '—'}</p>
              <p className="text-[13px] text-ink-soft">
                {plan ? `${usd(total)}/${per}` : ''} · {STATUS[b.status] ?? b.status}
              </p>
            </div>
            <div className="rounded-2xl bg-cream-soft p-4">
              <span className="text-[12px] font-medium text-ink-muted">Active students</span>
              <p className="num mt-1 font-display text-lg font-extrabold">
                {activeStudents}
                <span className="text-[13px] font-medium text-ink-muted"> / {b.limits.students?.toLocaleString('en-IN') ?? 'unlimited'}</span>
              </p>
              {b.limits.students != null && <ProgressBar value={activeStudents} max={b.limits.students} />}
            </div>
            <div className="rounded-2xl bg-cream-soft p-4">
              <span className="text-[12px] font-medium text-ink-muted">{b.cancelAtPeriodEnd ? 'Ends on' : 'Renews on'}</span>
              <p className="mt-1 font-display text-lg font-extrabold">{date(b.periodEnd) || '—'}</p>
              <p className="text-[13px] text-ink-soft">{b.cancelAtPeriodEnd ? 'Won’t renew' : `Billed ${per}ly`}</p>
            </div>
          </div>

          <div className="mt-4 flex flex-col gap-3 rounded-2xl border border-ink/10 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-semibold">Branches</p>
              <p className="text-[13px] text-ink-muted">
                {centers.length} in use · 1 included + {b.extraBranches} extra at {usd(addon)}/{per} each
              </p>
            </div>
            {owner && (
              <div className="flex items-center gap-2">
                <div className="flex items-center rounded-full ring-1 ring-ink/15">
                  <button className="icon-btn h-9 w-9" aria-label="Fewer branches" disabled={branches <= minBranches} onClick={() => setBranches((n) => Math.max(minBranches, n - 1))}>
                    <Minus className="h-4 w-4" strokeWidth={2} />
                  </button>
                  <span className="num w-8 text-center text-sm font-semibold">{branches}</span>
                  <button className="icon-btn h-9 w-9" aria-label="More branches" onClick={() => setBranches((n) => Math.min(50, n + 1))}>
                    <Plus className="h-4 w-4" strokeWidth={2} />
                  </button>
                </div>
                <button
                  className="btn-primary btn-sm"
                  disabled={!branchesChanged || busy !== null}
                  onClick={() =>
                    change(
                      { extraBranches: branches },
                      branches > b.extraBranches ? 'Branch added — create it from the center switcher at the top' : 'Branches updated',
                    )
                  }
                >
                  {busy === 'branches' && <Loader2 className="h-4 w-4 animate-spin" />}
                  {branchesChanged ? `Save · ${branches > b.extraBranches ? '+' : '−'}${usd(Math.abs(branches - b.extraBranches) * addon)}/${per}` : 'Save'}
                </button>
              </div>
            )}
          </div>
          {branchesChanged && <p className="mt-2 text-[12px] text-ink-muted">The difference for the rest of this billing period is charged (or credited) to your saved card now.</p>}

          {owner && (
            <div className="mt-4 flex flex-wrap gap-2">
              <button className="btn-primary btn-sm" onClick={() => setPicking(true)}>
                Change plan
              </button>
              {b.manageable && (
                <button className="btn-ghost btn-sm" onClick={portal} disabled={busy === 'portal'}>
                  {busy === 'portal' ? <Loader2 className="h-4 w-4 animate-spin" /> : <ExternalLink className="h-4 w-4" strokeWidth={1.8} />}
                  Card, invoices &amp; cancel
                </button>
              )}
            </div>
          )}
        </>
      )}

      <Modal open={picking} onClose={() => setPicking(false)} title="Change plan" description="Upgrades apply now; you pay only the difference for the rest of this period." size="xl">
        <div className="space-y-4">
          {b.available.some((a) => a.interval === 'year') && <IntervalSwitch value={interval} onChange={setInterval} />}
          <PlanCards
            interval={interval}
            available={b.available}
            current={interval === b.interval ? b.plan : null}
            busy={busy as PlanId | null}
            cta="Switch to"
            onChoose={(p) => change({ plan: p, interval }, `You’re on ${planById(p)!.name} now`)}
          />
          <BranchNote interval={interval} />
        </div>
      </Modal>
    </section>
  );
}

/** On the free trial: days left, the plan picked, and paying early (the trial's days aren't lost). */
function TrialBilling({ b, activeStudents }: { b: BillingSummary; activeStudents: number }) {
  const toast = useToast();
  const [interval, setInterval] = useState<Interval>('month');
  const [busy, setBusy] = useState<PlanId | null>(null);
  const plan = planById(b.plan);
  const once = b.prepaid?.available ?? [];
  const payable = once.length ? once : b.available;
  async function pay(p: PlanId) {
    setBusy(p);
    try {
      const res = await fetch(once.length ? '/api/billing/prepaid' : '/api/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan: p, interval }),
      });
      const json = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !json.url) throw new Error(json.error || 'Couldn’t open the payment page.');
      window.location.href = json.url;
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Couldn’t open the payment page.', 'error');
      setBusy(null);
    }
  }
  return (
    <>
      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl bg-cream-soft p-4">
          <span className="text-[12px] font-medium text-ink-muted">Plan</span>
          <p className="mt-1 font-display text-lg font-extrabold">{plan?.name ?? '—'}</p>
          <p className="text-[13px] text-ink-soft">Free trial</p>
        </div>
        <div className="rounded-2xl bg-cream-soft p-4">
          <span className="text-[12px] font-medium text-ink-muted">Free trial</span>
          <p className="mt-1 font-display text-lg font-extrabold">{b.trial.daysLeft} day{b.trial.daysLeft === 1 ? '' : 's'} left</p>
          <p className="text-[13px] text-ink-soft">Ends {date(b.trial.endsAt)}</p>
        </div>
        <div className="rounded-2xl bg-cream-soft p-4">
          <span className="text-[12px] font-medium text-ink-muted">Active students</span>
          <p className="num mt-1 font-display text-lg font-extrabold">
            {activeStudents}
            <span className="text-[13px] font-medium text-ink-muted"> / {b.limits.students?.toLocaleString('en-IN') ?? 'unlimited'}</span>
          </p>
        </div>
      </div>
      <div className="mt-4 space-y-4">
        {payable.some((a) => a.interval === 'year') && <IntervalSwitch value={interval} onChange={setInterval} />}
        {payable.length === 0 ? (
          <p className="rounded-2xl bg-cream-soft p-4 text-center text-sm text-ink-soft">Paying online opens soon. Your free trial keeps running.</p>
        ) : (
          <PlanCards interval={interval} available={payable} busy={busy} onChoose={pay} cta="Pay for" features={!once.length} />
        )}
      </div>
    </>
  );
}

interface PaidRow {
  id: string;
  plan: PlanId;
  interval: Interval;
  amount: number;
  currency: string;
  from: string;
  to: string;
  paidAt: string;
}

/** Paid by hand: the plan, until when, paying again (time is added on top) and past payments. */
function PrepaidBilling({ b, activeStudents }: { b: BillingSummary; activeStudents: number }) {
  const toast = useToast();
  const pre = b.prepaid!;
  const [interval, setInterval] = useState<Interval>(pre.interval ?? 'month');
  const [busy, setBusy] = useState<PlanId | null>(null);
  const [rows, setRows] = useState<PaidRow[] | null>(null);
  const plan = planById(pre.plan);
  useEffect(() => {
    fetch('/api/billing/prepaid', { cache: 'no-store' })
      .then((r) => r.json())
      .then((j: { payments?: PaidRow[] }) => setRows(j.payments ?? []))
      .catch(() => setRows([]));
  }, []);
  async function pay(p: PlanId) {
    setBusy(p);
    try {
      const res = await fetch('/api/billing/prepaid', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ plan: p, interval }) });
      const json = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !json.url) throw new Error(json.error || 'Couldn’t open the payment page.');
      window.location.href = json.url;
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Couldn’t open the payment page.', 'error');
      setBusy(null);
    }
  }
  return (
    <>
      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl bg-cream-soft p-4">
          <span className="text-[12px] font-medium text-ink-muted">Plan</span>
          <p className="mt-1 font-display text-lg font-extrabold">{plan?.name ?? '—'}</p>
          <p className="text-[13px] text-ink-soft">Paid {pre.interval === 'year' ? 'yearly' : 'monthly'}</p>
        </div>
        <div className={`rounded-2xl p-4 ${pre.remind ? 'bg-danger/10' : 'bg-cream-soft'}`}>
          <span className="text-[12px] font-medium text-ink-muted">Paid until</span>
          <p className="mt-1 font-display text-lg font-extrabold">{date(pre.until)}</p>
          <p className={`text-[13px] ${pre.remind ? 'font-semibold text-danger' : 'text-ink-soft'}`}>
            {pre.daysLeft} day{pre.daysLeft === 1 ? '' : 's'} left
          </p>
        </div>
        <div className="rounded-2xl bg-cream-soft p-4">
          <span className="text-[12px] font-medium text-ink-muted">Active students</span>
          <p className="num mt-1 font-display text-lg font-extrabold">
            {activeStudents}
            <span className="text-[13px] font-medium text-ink-muted"> / {b.limits.students?.toLocaleString('en-IN') ?? 'unlimited'}</span>
          </p>
        </div>
      </div>
      <div className="mt-4 space-y-4">
        {pre.available.some((a) => a.interval === 'year') && <IntervalSwitch value={interval} onChange={setInterval} />}
        <PlanCards interval={interval} available={pre.available} current={interval === pre.interval ? pre.plan : null} busy={busy} onChoose={pay} cta="Pay for" features={false} />
      </div>
      <div className="mt-6">
        <h3 className="text-sm font-semibold">Payments</h3>
        {rows === null ? (
          <p className="mt-2 text-sm text-ink-muted">Loading…</p>
        ) : rows.length === 0 ? (
          <p className="mt-2 text-sm text-ink-muted">No payments yet.</p>
        ) : (
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-[12px] text-ink-muted">
                <tr>
                  <th className="py-1.5 pr-3 font-medium">Paid on</th>
                  <th className="py-1.5 pr-3 font-medium">Plan</th>
                  <th className="py-1.5 pr-3 font-medium">Amount</th>
                  <th className="py-1.5 font-medium">Covers</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-t border-ink/5">
                    <td className="py-2 pr-3">{date(r.paidAt)}</td>
                    <td className="py-2 pr-3">
                      {planById(r.plan)?.name ?? r.plan} · {r.interval === 'year' ? '1 year' : '1 month'}
                    </td>
                    <td className="num py-2 pr-3">
                      {(r.amount / 100).toLocaleString('en-US', { style: 'currency', currency: r.currency || 'USD' })}
                    </td>
                    <td className="py-2 text-ink-soft">
                      {date(r.from)} – {date(r.to)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-2 text-[12px] text-ink-muted">Receipts are sent by email.</p>
      </div>
    </>
  );
}
