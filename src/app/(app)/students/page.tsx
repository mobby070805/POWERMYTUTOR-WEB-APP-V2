import type { Metadata } from 'next';
import { Suspense } from 'react';
import { StudentsView } from '@/components/views/StudentsView';

export const metadata: Metadata = { title: 'Students' };

export default function Page() {
  return (
    <Suspense>
      <StudentsView />
    </Suspense>
  );
}
