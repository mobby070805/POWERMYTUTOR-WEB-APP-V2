import type { Metadata } from 'next';
import { SchoolSetupView } from '@/components/views/SchoolSetupView';

export const metadata: Metadata = { title: 'School setup' };

export default function Page() {
  return <SchoolSetupView />;
}
