import type { Metadata } from 'next';
import { Suspense } from 'react';
import { MarksEntryView } from '@/components/views/MarksEntryView';

export const metadata: Metadata = { title: 'Marks entry' };

export default function Page() {
  return (
    <Suspense>
      <MarksEntryView />
    </Suspense>
  );
}
