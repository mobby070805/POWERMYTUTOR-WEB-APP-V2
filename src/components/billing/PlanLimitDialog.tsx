'use client';

import Link from 'next/link';
import { Modal } from '@/components/ui/Modal';
import { type BillingSummary, branchPrice, PLANS, planById, usd } from '@/lib/plans';

export interface LimitHit {
  kind: 'students' | 'branches';
  limit: number;
}

/** Shown when a save goes over the plan: what the limit is and the one step that lifts it. */
export function PlanLimitDialog({ hit, billing, onClose }: { hit: LimitHit | null; billing: BillingSummary; onClose: () => void }) {
  const plan = planById(billing.plan);
  const bigger = PLANS.find((p) => plan && p.monthly > plan.monthly && (p.students === null || p.students > (plan.students ?? 0)));
  const students = hit?.kind === 'students';
  return (
    <Modal
      open={Boolean(hit)}
      onClose={onClose}
      size="sm"
      title={students ? 'Student limit reached' : 'Add a branch to your plan'}
      description={
        students
          ? `Your ${plan?.name ?? ''} plan includes up to ${hit?.limit.toLocaleString('en-IN')} active students, so the last change wasn’t saved.`
          : `Your plan includes ${hit?.limit} branch${hit?.limit === 1 ? '' : 'es'}. Each extra branch costs the same as your plan${plan ? ` (${usd(branchPrice(plan, 'month'))}/month)` : ''}.`
      }
      footer={
        <>
          <button className="btn-ghost" onClick={onClose}>
            Not now
          </button>
          <Link href="/settings#billing" className="btn-primary" onClick={onClose}>
            {students ? (bigger ? `See ${bigger.name}` : 'See plans') : 'Add a branch'}
          </Link>
        </>
      }
    >
      <p className="text-sm text-ink-soft">
        {students
          ? bigger
            ? `${bigger.name} allows ${bigger.students === null ? 'unlimited' : bigger.students.toLocaleString('en-IN')} students for ${usd(bigger.monthly)}/month. Marking students who have left as inactive also frees up room.`
            : 'Marking students who have left as inactive frees up room.'
          : 'Add it from Settings → Billing; the new branch is ready as soon as the payment goes through.'}
      </p>
    </Modal>
  );
}
