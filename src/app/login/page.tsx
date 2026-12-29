import type { Metadata } from 'next';
import { Suspense } from 'react';
import { LoginForm } from '@/components/auth/LoginForm';
import { isGoogleConfigured } from '@/lib/google/server';

export const metadata: Metadata = { title: 'Log in' };
export const dynamic = 'force-dynamic';

export default function Page() {
  return (
    <Suspense>
      <LoginForm google={isGoogleConfigured()} />
    </Suspense>
  );
}
