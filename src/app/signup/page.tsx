import type { Metadata } from 'next';
import { SignupForm } from '@/components/auth/SignupForm';
import { isGoogleConfigured } from '@/lib/google/server';
import { passwordSignupsEnabled } from '@/lib/server/email';

export const metadata: Metadata = { title: 'Create your account' };
export const dynamic = 'force-dynamic';

export default function Page() {
  return <SignupForm google={isGoogleConfigured()} password={passwordSignupsEnabled()} />;
}
