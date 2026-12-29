import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AppLogin } from '@/components/portal/AppLogin';

export const metadata: Metadata = { title: 'Teacher & parent sign in' };

export default function Page() {
  return (
    <Suspense>
      <AppLogin />
    </Suspense>
  );
}
