'use client';

import { Loader2, Lock, X } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { AuthShell } from '@/components/auth/AuthShell';
import { type BillingSummary, type Interval, OPEN_STATUSES, type PlanId } from '@/lib/plans';
import { BranchNote, IntervalSwitch, PlanCards } from './PlanCards';

interface Me {
  user: { email: string; name: string };
  gate: 'verify' | 'billing' | null;
  next: string;
  billing: BillingSummary;
}

/**
 * Step two of signing up: pick a plan and pay on Dodo's checkout. Dodo sends the customer back
 * here with ?subscription_id=…; we confirm it with Dodo, then move on to setting up the center.
 */
export function ChoosePlan() {
  const params = useSearchParams();
  const returning = params.get('subscription_id');
  // Back from paying by hand (one-time payment): confirm it with Dodo before anything else.
  const prepaidBack = params.get('prepaid') === '1';
  const [me, setMe] = useState<Me | null>(null);
  const [interval, setInterval] = useState<Interval>('month');
  const [busy, setBusy] = useState<PlanId | null>(null);
  const [error, setError] = useState(
    params.get('status') === 'failed'
      ? 'The payment didn’t go through. Nothing was charged — try again or use another card.'
      : params.get('cancelled') === '1'
        ? 'Payment cancelled. Nothing was charged.'
        : '',
  );
  const [confirming, setConfirming] = useState((Boolean(returning) || prepaidBack) && params.get('status') !== 'failed');

  useEffect(() => {
    let alive = true;
    const load = async () => {
      const res = await fetch('/api/auth/me', { cache: 'no-store' });
      if (res.status === 401) return window.location.replace('/login?next=/billing');
      const m = (await res.json()) as Me;
      if (m.gate === 'verify') return window.location.replace('/verify-email');
      if (m.gate === null) return window.location.replace(m.next);
      if (alive) setMe(m);
    };
    // Back from checkout: ask the server to read the subscription from Dodo (the webhook may lag).
    const confirm = async () => {
      if (prepaidBack) {
        for (let i = 0; i < 15 && alive; i++) {
          const res = await fetch('/api/billing/prepaid/confirm', { method: 'POST' });
          if (res.ok) {
            const { billing } = (await res.json()) as { billing: BillingSummary };
            if (billing.prepaid?.active || OPEN_STATUSES.includes(billing.status)) return load();
          }
          await new Promise((r) => setTimeout(r, 2000));
        }
        if (alive) {
          setConfirming(false);
          setError('We haven’t received the payment confirmation yet. If you paid, refresh in a minute — it will appear.');
          load();
        }
        return;
      }
      for (let i = 0; i < 15 && alive; i++) {
        const res = await fetch('/api/billing/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ subscriptionId: returning }),
        });
        if (res.ok) {
          const { billing } = (await res.json()) as { billing: BillingSummary };
          if (OPEN_STATUSES.includes(billing.status)) return load();
        }
        await new Promise((r) => setTimeout(r, 2000));
      }
      if (alive) {
        setConfirming(false);
        setError('We haven’t received the payment confirmation yet. If you were charged, refresh in a minute — it will appear.');
        load();
      }
    };
    (confirming ? confirm() : load()).catch(() => alive && setError('Couldn’t reach the server. Check your connection and refresh.'));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function startTrial(plan: PlanId) {
    setBusy(plan);
    setError('');
    try {
      const res = await fetch('/api/billing/trial', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ plan }) });
      const json = (await res.json().catch(() => ({}))) as { next?: string; error?: string };
      if (!res.ok) throw new Error(json.error || 'Couldn’t start the free trial.');
      window.location.replace(json.next || '/onboarding');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t start the free trial.');
      setBusy(null);
    }
  }

  async function choose(plan: PlanId) {
    setBusy(plan);
    setError('');
    try {
      const once = (me?.billing.prepaid?.available.length ?? 0) > 0;
      const res = await fetch(once ? '/api/billing/prepaid' : '/api/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan, interval }),
      });
      const json = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !json.url) throw new Error(json.error || 'Couldn’t open the payment page.');
      window.location.href = json.url;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t open the payment page.');
      setBusy(null);
    }
  }

  if (confirming || !me) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-2 bg-cream-soft px-6 text-center text-sm text-ink-muted" role="status">
        <Loader2 className="h-5 w-5 animate-spin" />
        {confirming ? 'Confirming your payment…' : 'Loading plans…'}
        {error && <p className="mt-2 max-w-sm text-[13px] font-medium text-danger">{error}</p>}
      </div>
    );
  }

  const once = me.billing.prepaid?.available ?? [];
  const payable = once.length ? once : me.billing.available;
  const yearly = payable.some((a) => a.interval === 'year');
  const planEnded = Boolean(me.billing.prepaid?.ended);
  const lapsed = ['on_hold', 'cancelled', 'expired', 'failed', 'paused'].includes(me.billing.status);
  const trial = me.billing.trial;
  const ALL = (['starter', 'growth', 'pro'] as PlanId[]).map((plan) => ({ plan, interval }));

  return (
    <AuthShell
      title={trial.available ? 'Start your' : trial.ended ? 'Your free trial has' : planEnded ? 'Your plan has' : lapsed ? 'Renew your' : 'Choose your'}
      accent={trial.available ? `${trial.days}-day free trial` : trial.ended || planEnded ? 'ended' : 'plan'}
      sub={
        trial.available
          ? `Use everything free for ${trial.days} days. No card needed.`
          : trial.ended
            ? 'Choose a plan to carry on. Your data is safe.'
            : planEnded
              ? 'Renew to continue.'
            : lapsed
              ? 'Your subscription isn’t active, so the app is paused. Your data is safe — pick a plan to carry on where you left off.'
              : 'Every plan includes the whole app. Pick the one that fits how many students you teach.'
      }
      wide="xl"
      bare
      footer={
        <span className="inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
          Signed in as <span className="font-medium text-ink">{me.user.email}</span>
          <button
            className="font-semibold text-ink underline"
            onClick={async () => {
              await fetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
              window.location.replace('/login');
            }}
          >
            Use another account
          </button>
        </span>
      }
    >
      <div className="space-y-5">
        {yearly && !trial.available && <IntervalSwitch value={interval} onChange={setInterval} />}
        {trial.available ? (
          <PlanCards interval="month" available={ALL.map((a) => ({ ...a, interval: 'month' as Interval }))} busy={busy} onChoose={startTrial} cta="Start free trial on" features={false} />
        ) : payable.length === 0 ? (
          <p className="rounded-2xl bg-cream-soft p-4 text-center text-sm text-ink-soft">Payments are being set up. Please check back shortly.</p>
        ) : (
          <PlanCards interval={interval} available={payable} busy={busy} onChoose={choose} cta={once.length ? 'Pay for' : 'Start with'} features={false} />
        )}
        {!once.length && <BranchNote interval={interval} />}
        {error && (
          <p className="flex items-center justify-center gap-1.5 text-center text-[13px] font-medium text-danger">
            <X className="h-4 w-4 shrink-0" strokeWidth={2} />
            {error}
          </p>
        )}
        <p className="flex items-center justify-center gap-1.5 text-[12px] text-ink-muted">
          <Lock className="h-3.5 w-3.5" strokeWidth={1.8} />
          {trial.available
            ? `Free for ${trial.days} days · after that, pay to keep using it · nothing is charged automatically`
            : once.length
              ? 'Secure payment by Dodo Payments'
              : 'Secure checkout by Dodo Payments · taxes shown before you pay · cancel any time'}
        </p>
      </div>
    </AuthShell>
  );
}
