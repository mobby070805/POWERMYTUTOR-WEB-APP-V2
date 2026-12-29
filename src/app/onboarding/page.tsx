import type { Metadata } from 'next';
import { Onboarding } from '@/components/auth/Onboarding';

export const metadata: Metadata = { title: 'Set up your center' };

export default function Page() {
  return <Onboarding />;
}
