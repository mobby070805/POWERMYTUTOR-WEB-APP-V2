import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ExamsView } from '@/components/views/ExamsView';

export const metadata: Metadata = { title: 'Exams' };

export default function Page() {
  return (
    <Suspense>
      <ExamsView />
    </Suspense>
  );
}
