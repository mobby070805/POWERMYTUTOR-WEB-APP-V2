import type { Metadata } from 'next';
import { Suspense } from 'react';
import { FeesView } from '@/components/views/FeesView';

export const metadata: Metadata = { title: 'Fees' };

export default function Page() {
  return (
    <Suspense>
      <FeesView />
    </Suspense>
  );
}
