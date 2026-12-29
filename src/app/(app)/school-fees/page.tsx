import type { Metadata } from 'next';
import { SchoolFeesView } from '@/components/views/SchoolFeesView';

export const metadata: Metadata = { title: 'School fees' };

export default function Page() {
  return <SchoolFeesView />;
}
