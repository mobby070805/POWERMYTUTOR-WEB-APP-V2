import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ResultsView } from '@/components/views/ResultsView';

export const metadata: Metadata = { title: 'Results' };

export default function Page() {
  return (
    <Suspense>
      <ResultsView />
    </Suspense>
  );
}
