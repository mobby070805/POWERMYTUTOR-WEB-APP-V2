'use client';

import { Check, Loader2 } from 'lucide-react';
import { INCLUDED, type Interval, PLANS, type PlanId, price, usd } from '@/lib/plans';

/** Monthly / yearly switch; only shown when yearly products exist. */
export function IntervalSwitch({ value, onChange }: { value: Interval; onChange: (v: Interval) => void }) {
  return (
    <div className="mx-auto flex w-fit items-center gap-1 rounded-full bg-white p-1 ring-1 ring-ink/10">
      {(['month', 'year'] as Interval[]).map((i) => (
        <button
          key={i}
          type="button"
          aria-pressed={value === i}
          onClick={() => onChange(i)}
          className={`rounded-full px-4 py-1.5 text-[13px] font-semibold transition ${value === i ? 'bg-brand text-white' : 'text-ink-soft hover:text-ink'}`}
        >
          {i === 'month' ? 'Monthly' : 'Yearly'}
        </button>
      ))}
    </div>
  );
}

/**
 * The three plans side by side. Every plan includes the whole app; they differ only in how many
 * active students they allow — so that's what each card leads with.
 */
export function PlanCards({
  interval,
  available,
  current,
  busy,
  onChoose,
  cta = 'Choose',
  features = true,
}: {
  interval: Interval;
  available: { plan: PlanId; interval: Interval }[];
  current?: PlanId | null;
  busy?: PlanId | null;
  onChoose: (plan: PlanId) => void;
  cta?: string;
  /** The list of what every plan includes (left out on the free-trial screen). */
  features?: boolean;
}) {
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
      {PLANS.map((p) => {
        const can = available.some((a) => a.plan === p.id && a.interval === interval);
        const isCurrent = current === p.id;
        return (
          <div key={p.id} className="flex flex-col rounded-3xl bg-white p-5 ring-1 ring-ink/10">
            <div className="flex items-center justify-between gap-2">
              <span className="font-display text-[17px] font-extrabold">{p.name}</span>
            </div>
            <p className="mt-1 text-[13px] text-ink-muted">{p.blurb}</p>
            <p className="mt-4 flex items-baseline gap-1">
              <span className="num font-display text-[2.2rem] font-extrabold leading-none tracking-tight">{usd(price(p, interval))}</span>
              <span className="text-[13px] text-ink-muted">/{interval === 'year' ? 'year' : 'month'}</span>
            </p>
            <p className="mt-3 rounded-2xl bg-cream-soft px-3 py-2 text-[13px] font-semibold">
              {p.students === null ? 'Unlimited students' : `Up to ${p.students.toLocaleString('en-IN')} active students`}
            </p>
            {features ? (
              <ul className="mt-3 flex-1 space-y-1.5 text-[13px] text-ink-soft">
                {INCLUDED.map((f) => (
                  <li key={f} className="flex gap-2">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink" strokeWidth={2.4} />
                    {f}
                  </li>
                ))}
              </ul>
            ) : (
              <div className="flex-1" />
            )}
            <button
              type="button"
              disabled={!can || isCurrent || Boolean(busy)}
              onClick={() => onChoose(p.id)}
              className={`mt-5 w-full py-2.5 ${isCurrent ? 'btn-ink' : 'btn-primary'} disabled:opacity-50`}
            >
              {busy === p.id && <Loader2 className="h-4 w-4 animate-spin" />}
              {isCurrent ? 'Current plan' : can ? `${cta} ${p.name}` : 'Coming soon'}
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function BranchNote(_: { interval: Interval }) {
  return (
    <p className="text-center text-[13px] text-ink-muted">
      Every plan includes one branch. Each extra branch costs the same as the plan. Add one any time from Settings.
    </p>
  );
}
