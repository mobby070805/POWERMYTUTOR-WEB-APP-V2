import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ChoosePlan } from '@/components/billing/ChoosePlan';

export const metadata: Metadata = { title: 'Choose your plan' };

export default function Page() {
  return (
    <Suspense>
      <ChoosePlan />
    </Suspense>
  );
}
